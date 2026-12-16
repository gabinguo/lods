import { extname, isAbsolute, join, normalize } from 'node:path'
import { createServer } from 'node:net'
import { statSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { Hono } from 'hono'
import { serve } from '@hono/node-server'
import { serveStatic } from '@hono/node-server/serve-static'
import { compress } from 'hono/compress'
import type { Context } from 'hono'
import { GitError, blameLine, blobContents, branch, commitDiff, commonDir, gitDir, listCommits, listRefs, rangeDiff, rangeEnds, rangeFrom, readWorktreeFile, repoName, treeDiff, worktreeTree } from './git.js'
import { CommentStore, PatchsetStore } from './store.js'
import { TsWorker, tsMissing } from './tsWorker.js'
import { LspClient } from './lsp.js'
import { loadConfig } from './config.js'
import { JsonFile, migrateFromGitDir, stateDir, stateRoot } from './state.js'
import { repoRoot } from './git.js'
import type { Comment } from './types.js'

/** When a file was last written, or 0 when it cannot be read. */
const writtenAt = (file: string) => {
  try {
    return statSync(file).mtimeMs
  } catch {
    return 0
  }
}
// The code this process runs, as it stood on disk when the process loaded it.
// The page is read from disk on every load and the server is not, so after a
// rebuild an open terminal goes on serving a new page from old code: endpoints
// the page calls are missing and what it saves is dropped.
const SELF = fileURLToPath(import.meta.url)
const LOADED_AT = writtenAt(SELF)

export function createApp(opts: { clientDir: string; base: string | null; config?: string; host?: string }) {
  const app = new Hono()

  // any web page can reach a server on loopback: a DNS-rebinding page by
  // pointing its own hostname at 127.0.0.1, any other page with a cross-origin
  // POST. Answer only a Host this server was started for, and refuse a request
  // a browser marked as coming from another origin.
  const wildcard = opts.host === '0.0.0.0' || opts.host === '::'
  const hosts = new Set(['localhost', '127.0.0.1', '[::1]', opts.host?.includes(':') ? `[${opts.host}]` : opts.host])
  app.use('*', async (c, next) => {
    const url = new URL(c.req.url)
    if (!wildcard && !hosts.has(url.hostname)) return c.json({ error: `unexpected Host: ${url.hostname}` }, 403)
    const origin = c.req.header('Origin')
    if (origin && origin !== url.origin) return c.json({ error: `cross-origin request from ${origin}` }, 403)
    await next()
  })

  // A review is mostly text on the wire: the patch, both versions of every
  // file, the bundle. Gzip cuts all of it by about two thirds, and the CPU it
  // costs is free next to the git subprocesses on the same event loop.
  app.use('*', compress())

  // Vite hashes asset filenames, so a name can never mean two things: cache
  // them forever and a reload costs nothing. index.html has no hash and must
  // stay revalidated or a rebuild would never reach an open tab.
  app.use('/assets/*', async (c, next) => {
    await next()
    c.header('Cache-Control', 'public, max-age=31536000, immutable')
  })
  const root = repoRoot()
  const config = loadConfig(root, opts.config)
  const TS_EXT = ['.ts', '.tsx', '.mts', '.cts', '.js', '.jsx', '.mjs', '.cjs']
  const lspExt = Object.values(config.languages ?? {}).flatMap((l) => l.extensions)
  // Review state lives in one place outside the repository, so closing the
  // server does not lose a half-finished review.
  const dir = stateDir(root)
  migrateFromGitDir(gitDir(), dir)
  /**
   * One repository holds reviews of many branches, and comments and review
   * rounds belong to exactly one of them: without this, a comment left on a
   * feature branch would surface while reviewing the next one. Read per request
   * rather than once, because a checkout happens under a running server.
   * ponytail: every detached HEAD is one review named "HEAD"; give it the sha
   * only if reviewing detached checkouts side by side ever becomes a thing.
   */
  const review = () => branch() || 'HEAD'
  const store = new CommentStore(join(dir, 'comments.json'), review())
  const patchsets = new PatchsetStore(join(dir, 'patchsets.json'), review())
  const viewed = new JsonFile<Record<string, string[]>>(join(dir, 'viewed.json'), {})
  // hunks ticked off inside a file not yet read to the end: view, then path, then hunk keys
  const viewedHunks = new JsonFile<Record<string, Record<string, string[]>>>(join(dir, 'viewed-hunks.json'), {})
  // the review scope is kept per worktree; the last one set in any worktree of
  // the project seeds a worktree that has none yet, since they review the same code
  type Scope = { rules: string[]; hide: string[] }
  const scope = new JsonFile<Scope | null>(join(dir, 'scope.json'), null)
  const projectScopes = new JsonFile<Record<string, Scope>>(join(stateRoot(), 'project-scopes.json'), {})
  const project = commonDir()
  // interface preferences are kept here rather than only in the browser: the
  // server takes a random free port by default, every port is its own origin,
  // and so localStorage starts empty on each run
  const prefs = new JsonFile<Record<string, unknown>>(join(stateRoot(), 'prefs.json'), {})

  // The review base starts from the command line but can be changed from the
  // sidebar; restarting the server to review a different range is not a workflow.
  let base = opts.base

  app.get('/api/meta', async (c) => {
    let baseError: string | null = null
    const [commits, refs] = await Promise.all([
      base
        ? listCommits(base).catch((e) => {
            baseError = e instanceof GitError ? e.message : String(e)
            return []
          })
        : [],
      listRefs(),
    ])
    return answer(c, {
      repoName: repoName(),
      stale: writtenAt(SELF) !== LOADED_AT,
      branch: branch(),
      base,
      baseError,
      commits,
      refs,
      patchsets: patchsets.forReview(review()),
      languages: [...TS_EXT, ...lspExt],
      collapseOver: config.collapseOver ?? 500,
      diagnostics: config.diagnostics ?? false,
      excluded: config.exclude ?? [],
      environments: Object.entries(config.languages ?? {}).map(([name, l]) => ({
        name,
        extensions: l.extensions,
        detail: describeEnv(l),
      })),
    })
  })

  app.put('/api/base', async (c) => {
    const { base: next } = await c.req.json<{ base: string | null }>()
    if (next) {
      try {
        await listCommits(next)
      } catch (e) {
        return c.json({ error: e instanceof GitError ? e.message : String(e) }, 400)
      }
    }
    base = next || null
    return c.json({ base })
  })

  // `since:N` = what changed after review round N. `since:N..M` compares two rounds.
  async function computePatch(commit?: string): Promise<{ patch: string } | { error: string }> {
    const since = /^since(?::(\d+))?(?:\.\.(\d+))?$/.exec(commit ?? '')
    if (since) {
      const from = since[1] ? patchsets.get(review(), Number(since[1])) : patchsets.latest(review())
      if (!from) return { error: since[1] ? `no review round ${since[1]}` : 'no review rounds yet — press m to mark one' }
      const to = since[2] ? patchsets.get(review(), Number(since[2])) : null
      if (since[2] && !to) return { error: `no review round ${since[2]}` }
      return { patch: await treeDiff(from.tree, to?.tree, config.exclude) }
    }
    return { patch: await (commit && commit !== 'all' ? commitDiff(commit, config.exclude) : rangeDiff(base, config.exclude)) }
  }

  // Every open tab polls the diff, and so can several requests of one page at
  // once: while one computation of a view is running, later asks for the same
  // view wait for it rather than starting git again.
  const running = new Map<string, Promise<{ patch: string } | { error: string }>>()
  function sharedPatch(commit?: string) {
    const key = patchKey(commit)
    let p = running.get(key)
    if (!p) {
      p = computePatch(commit).finally(() => running.delete(key))
      running.set(key, p)
    }
    return p
  }

  // The page asks for both versions of every file right after it reads the
  // diff, and each ask has to prove the file is in that diff. Checking against
  // the patch last served, rather than running the whole diff again per file,
  // is also the right answer: those are the object ids the page is holding.
  let served: { key: string; at: number; patch: string; versions: Set<string> } | null = null
  const patchKey = (commit?: string) => `${base}\0${commit || 'all'}`
  /** The versions of each file in the patch last served, as "path\0old\0new". */
  async function currentVersions(commit?: string): Promise<Set<string>> {
    if (served && served.key === patchKey(commit) && Date.now() - served.at < 10_000) return served.versions
    const r = await sharedPatch(commit)
    return patchVersions('patch' in r ? r.patch : '')
  }

  app.get('/api/diff', async (c) => {
    const commit = c.req.query('commit')
    const r = await sharedPatch(commit)
    if ('error' in r) return c.json(r, 404)
    // an unchanged patch keeps its index: polls re-serve the same string every few seconds
    const versions = served?.patch === r.patch ? served.versions : patchVersions(r.patch)
    served = { key: patchKey(commit), at: Date.now(), patch: r.patch, versions }
    return answer(c, r)
  })

  app.get('/api/patchsets', (c) => c.json(patchsets.forReview(review())))

  // "Mark reviewed": remember the worktree as it is now, as a new review round.
  app.post('/api/patchsets', async (c) => {
    const { label } = await c.req.json<{ label?: string }>().catch(() => ({ label: undefined }))
    return c.json(patchsets.add(review(), await worktreeTree(), label), 201)
  })

  app.get('/api/viewed', (c) => c.json(viewed.read()))

  app.get('/api/scope', (c) => c.json(scope.read() ?? projectScopes.read()[project] ?? { rules: [], hide: [] }))

  app.put('/api/scope', async (c) => {
    const b = await c.req.json<Partial<Scope>>().catch(() => null)
    const strings = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === 'string')
    if (!b || !strings(b.rules) || !strings(b.hide)) return c.json({ error: 'rules and hide must be string arrays' }, 400)
    const next = { rules: b.rules, hide: b.hide }
    projectScopes.write({ ...projectScopes.read(), [project]: next })
    return c.json(scope.write(next))
  })

  app.get('/api/prefs', (c) => c.json(prefs.read()))

  app.put('/api/prefs', async (c) => {
    const b = await c.req.json<unknown>().catch(() => null)
    if (!b || typeof b !== 'object' || Array.isArray(b)) return c.json({ error: 'an object of preferences is required' }, 400)
    return c.json(prefs.write({ ...prefs.read(), ...b }))
  })

  app.put('/api/viewed', async (c) => {
    const { view, files } = await c.req.json<{ view: string; files: string[] }>()
    if (typeof view !== 'string' || !Array.isArray(files) || !files.every((f) => typeof f === 'string')) return c.json({ error: 'view and files required' }, 400)
    const all = viewed.read()
    if (files.length) all[view] = files
    else delete all[view]
    return c.json(viewed.write(all))
  })

  app.get('/api/viewed-hunks', (c) => c.json(viewedHunks.read()))

  // one call carries every file a tick touched: marking a whole review viewed is one write
  app.put('/api/viewed-hunks', async (c) => {
    const b = await c.req.json<{ view?: unknown; files?: unknown }>().catch(() => null)
    const files = b?.files
    const ok =
      typeof b?.view === 'string' && !!files && typeof files === 'object' && !Array.isArray(files) &&
      Object.values(files).every((v) => Array.isArray(v) && v.every((k) => typeof k === 'string'))
    if (!ok) return c.json({ error: 'view and files required' }, 400)
    const all = viewedHunks.read()
    const view = { ...all[b!.view as string] }
    for (const [path, keys] of Object.entries(files as Record<string, string[]>)) {
      if (keys.length) view[path] = keys
      else delete view[path]
    }
    if (Object.keys(view).length) all[b!.view as string] = view
    else delete all[b!.view as string]
    return c.json(viewedHunks.write(all))
  })

  /**
   * Both versions of a file, so the client can rebuild a whole-file diff and
   * expand context beyond the hunks. The blob ids must match the diff being
   * reviewed, which keeps arbitrary repository objects unreachable.
   */
  type Want = { path: string; oldOid: string; newOid: string }
  /**
   * Read both sides of each file asked for, all blobs from one git process.
   * A zero oid is git's /dev/null side. A non-zero oid missing from the object
   * database is an unstaged worktree blob, whose hash git computes without
   * storing it, so the file on disk stands in. `cached` is true when every side
   * is a real blob: addressed by content hash, that answer can never change.
   */
  async function readVersions(wants: Want[]) {
    const zero = (o: string) => /^0+$/.test(o)
    const blobs = await blobContents(wants.flatMap((w) => [w.oldOid, w.newOid]))
    return wants.map((w) => {
      const oldText = zero(w.oldOid) ? '' : blobs.get(w.oldOid)
      const newBlob = zero(w.newOid) ? '' : blobs.get(w.newOid)
      const newText = newBlob ?? readWorktreeFile(w.path)
      if (oldText == null || newText == null) return null
      return { old: oldText, new: newText, cached: newBlob != null }
    })
  }

  app.get('/api/file-versions', async (c) => {
    const w = { path: c.req.query('path') ?? '', oldOid: c.req.query('oldOid') ?? '', newOid: c.req.query('newOid') ?? '' }
    if (!w.path || !insideRepo(w.path)) return c.json({ error: 'bad path' }, 400)
    const versions = await currentVersions(c.req.query('commit'))
    if (!versions.has(versionKey(w))) return c.json({ error: 'not part of the diff being reviewed' }, 404)
    const [r] = await readVersions([w])
    if (!r) return c.json({ error: 'content unavailable' }, 404)
    if (r.cached) c.header('Cache-Control', 'private, max-age=31536000, immutable')
    return c.json({ old: r.old, new: r.new })
  })

  /**
   * Both versions of many files in one request: the page asks for every file of
   * the review as soon as it has the diff. Each answer lines up with the file
   * asked for, null where that file is not in the diff or cannot be read.
   */
  app.post('/api/file-versions', async (c) => {
    const b = await c.req.json<{ commit?: unknown; files?: unknown }>().catch(() => null)
    const files = b?.files
    const ok = Array.isArray(files) && files.every((f) => f && typeof f.path === 'string' && typeof f.oldOid === 'string' && typeof f.newOid === 'string')
    if (!ok) return c.json({ error: 'files of { path, oldOid, newOid } required' }, 400)
    const versions = await currentVersions(typeof b?.commit === 'string' ? b.commit : undefined)
    const wants = (files as Want[]).map((f) => (f.path && insideRepo(f.path) && versions.has(versionKey(f)) ? f : null))
    const read = await readVersions(wants.filter((w): w is Want => !!w))
    let i = 0
    return c.json({ files: wants.map((w) => (w ? read[i++] : null)) })
  })

  app.get('/api/comments', (c) => answer(c, store.forReview(review())))

  app.post('/api/comments', async (c) => {
    const b = await c.req.json<Partial<Comment>>()
    // lineNumber 0 is a comment on the whole file
    const text = (v: unknown): v is string => typeof v === 'string'
    if (!text(b.filePath) || !b.filePath || !text(b.body) || !b.body || !Number.isInteger(b.lineNumber) || b.lineNumber! < 0) return c.json({ error: 'filePath, side, lineNumber, body required' }, 400)
    if (b.side !== 'additions' && b.side !== 'deletions') return c.json({ error: "side must be 'additions' or 'deletions'" }, 400)
    const comment: Comment = {
      id: crypto.randomUUID(),
      review: review(),
      commit: text(b.commit) && b.commit ? b.commit : 'all',
      filePath: b.filePath,
      side: b.side,
      lineNumber: b.lineNumber!,
      ...(Number.isInteger(b.startLine) && b.startLine! > 0 && b.startLine! < b.lineNumber! ? { startLine: b.startLine } : {}),
      lineContent: text(b.lineContent) ? b.lineContent : '',
      body: b.body,
      status: b.status === 'open' ? 'open' : 'draft',
      createdAt: Date.now(),
      replies: [],
    }
    return c.json(store.add(comment), 201)
  })

  app.patch('/api/comments/:id', async (c) => {
    const { body, status } = await c.req.json<{ body?: string; status?: Comment['status'] }>()
    if (body !== undefined && (typeof body !== 'string' || !body)) return c.json({ error: 'body must be a non-empty string' }, 400)
    if (status !== undefined && !['draft', 'open', 'resolved'].includes(status)) return c.json({ error: "status must be 'draft', 'open' or 'resolved'" }, 400)
    const updated = store.update(c.req.param('id'), { body, status })
    return updated ? c.json(updated) : c.json({ error: 'not found' }, 404)
  })

  app.post('/api/comments/:id/replies', async (c) => {
    const { body, author = 'agent' } = await c.req.json<{ body: string; author?: string }>()
    if (typeof body !== 'string' || typeof author !== 'string' || !body) return c.json({ error: 'body required' }, 400)
    const updated = store.reply(c.req.param('id'), { id: crypto.randomUUID(), author, body, createdAt: Date.now() })
    return updated ? c.json(updated) : c.json({ error: 'not found' }, 404)
  })

  app.delete('/api/comments/:id', (c) => (store.remove(c.req.param('id')) ? c.json({ ok: true }) : c.json({ error: 'not found' }, 404)))

  // --- language intelligence ---
  // TypeScript/JS: in-process language service. Anything else: an LSP server from .lods.json.
  interface Provider {
    definition(p: string, l: number, c: number): unknown
    references(p: string, l: number, c: number): unknown
    hover(p: string, l: number, c: number): unknown
    diagnostics(p: string): unknown
  }
  let ts: TsWorker | null | undefined
  let tsError = ''
  const lsps = new Map<string, LspClient>()
  const provider = (path: string): Provider | string => {
    const ext = extname(path)
    if (TS_EXT.includes(ext)) {
      if (ts === undefined) {
        const tsRoot = config.typescript?.root ? join(root, config.typescript.root) : root
        const missing = tsMissing(tsRoot, config.typescript?.tsconfig)
        if (missing) {
          ts = null
          tsError = missing
        } else {
          ts = new TsWorker({ root: tsRoot, tsconfig: config.typescript?.tsconfig, repoRoot: root })
          process.on('exit', () => ts?.dispose())
        }
      }
      return ts ?? tsError
    }
    for (const [name, cfg] of Object.entries(config.languages ?? {})) {
      if (!cfg.extensions.includes(ext)) continue
      let client = lsps.get(name)
      // a server that crashed is started again by the next request, not left dead until lods restarts
      if (!client || client.dead) {
        // hooked with the first server, so an app that never starts one leaves the process alone
        if (!lsps.size) process.on('exit', () => lsps.forEach((c) => c.dispose()))
        lsps.set(name, (client = new LspClient(name, cfg, root)))
      }
      return client
    }
    return explainMissing(ext || path)
  }

  const at = (c: { req: { query: (k: string) => string | undefined } }) => ({
    path: c.req.query('path') ?? '',
    line: Number(c.req.query('line')),
    col: Number(c.req.query('col')),
  })

  app.get('/api/lang/:op', async (c) => {
    const { path, line, col } = at(c)
    if (!path) return c.json({ error: 'path required' }, 400)
    if (!insideRepo(path)) return c.json({ error: 'path is outside the repository' }, 403)
    const l = provider(path)
    if (typeof l === 'string') return c.json({ error: l }, 501)
    try {
      switch (c.req.param('op')) {
        case 'definition': return c.json(await l.definition(path, line, col))
        case 'references': return c.json(await l.references(path, line, col))
        case 'hover': return c.json(await l.hover(path, line, col))
        case 'diagnostics': return c.json(await l.diagnostics(path))
        default: return c.json({ error: 'unknown op' }, 404)
      }
    } catch (e) {
      return c.json({ error: scrub((e as Error).message) }, 422)
    }
  })

  /**
   * Blame for one line of the diff being reviewed. The revision follows from
   * the view, never from the client: the new side of a commit is that commit,
   * its old side the parent; the new side of the range is the worktree, its old
   * side the base. A review round is a tree, not a commit, so its old side has no blame.
   */
  app.get('/api/blame', async (c) => {
    const path = c.req.query('path') ?? ''
    const line = Number(c.req.query('line'))
    const side = c.req.query('side')
    const commit = c.req.query('commit') ?? 'all'
    if (!path || !insideRepo(path) || !Number.isInteger(line) || line < 1) return c.json({ error: 'bad path or line' }, 400)
    const old = side === 'deletions'
    let rev: string | null
    if (commit.startsWith('since')) {
      if (old || commit.includes('..')) return c.json(null)
      rev = null
    } else if (commit !== 'all') {
      if (!/^[0-9a-f]{4,64}$/.test(commit)) return c.json({ error: 'bad commit' }, 400)
      rev = old ? `${commit}^` : commit
    } else if (base?.includes('..')) {
      try {
        const { from, to } = await rangeEnds(base)
        rev = old ? from : to
      } catch {
        return c.json(null)
      }
    } else {
      if (!old) rev = null
      else {
        try {
          rev = await rangeFrom(base)
        } catch {
          return c.json(null)
        }
      }
    }
    return c.json(await blameLine(path, line, rev))
  })

  app.get('/api/file', (c) => {
    const path = c.req.query('path') ?? ''
    const text = readWorktreeFile(path)
    return text === null ? c.json({ error: 'not found' }, 404) : c.json({ path, text })
  })

  /**
   * Submit the review: every draft becomes visible at once, the way a reviewer
   * sends one round of feedback instead of a stream of half-thoughts.
   */
  app.post('/api/review/submit', (c) => {
    const published = store.forReview(review()).filter((x) => x.status === 'draft')
    for (const d of published) store.update(d.id, { status: 'open' })
    return c.json({ published: published.length })
  })

  // An unmatched /api/ path must not fall through to the single-page app: a
  // script would read HTML with status 200 as success.
  app.all('/api/*', (c) => c.json({ error: `no such endpoint: ${c.req.method} ${c.req.path}` }, 404))

  app.use('/*', serveStatic({ root: opts.clientDir }))
  app.get('*', serveStatic({ root: opts.clientDir, path: 'index.html' }))

  // Git refuses plenty of things the caller can fix (an unknown revision, most
  // often). Answer with git's own words instead of a bare 500.
  app.onError((err, c) => {
    if (err instanceof GitError) return c.json({ error: err.message }, 400)
    // a body that is not JSON is the caller's mistake too
    if (err instanceof SyntaxError) return c.json({ error: `bad JSON: ${err.message}` }, 400)
    console.error(err)
    return c.json({ error: scrub(err.message) }, 500)
  })

  return app
}

  /**
   * Say why a file has no language support, and name the fix. "Add one under
   * languages" is unhelpful when the real answer is "install pyright".
   */
  function explainMissing(ext: string): string {
    if (['.py', '.pyi'].includes(ext)) {
      return (
        'Python navigation needs pyright, which is not on PATH. ' +
        'Install it with `npm i -g pyright` or `pip install pyright`, then restart lods. ' +
        'It picks up the virtualenv you have activated, or one in the project.'
      )
    }
    return `No language server for ${ext} files. Add one under "languages" in .lods.json.`
  }

/** A one-line summary of what a language server is bound to, for the sidebar. */
function describeEnv(l: { settings?: unknown }): string {
  const py = (l.settings as { python?: { pythonPath?: string } } | undefined)?.python?.pythonPath
  return py ?? ''
}

const versionKey = (w: { path: string; oldOid: string; newOid: string }) => `${w.path}\0${w.oldOid}\0${w.newOid}`

/** Every path the patch really contains, at its blob ids, keyed as versionKey has them. */
function patchVersions(patch: string): Set<string> {
  const out = new Set<string>()
  for (const chunk of patch.split(/^(?=diff --git )/m)) {
    const name = /^\+\+\+ [ab]\/([^\t\r\n]+)/m.exec(chunk)
    const index = /^index ([0-9a-f]+)\.\.([0-9a-f]+)/m.exec(chunk)
    if (name && index) out.add(versionKey({ path: name[1].trim(), oldOid: index[1], newOid: index[2] }))
  }
  return out
}

/**
 * JSON with a version tag. The page polls the diff, the metadata and the
 * comments every few seconds and almost every answer is the one it already
 * holds: a page that sends the tag back gets a bodiless 304 instead of the
 * whole patch again, and skips parsing it.
 */
function answer(c: Context, value: unknown) {
  const body = JSON.stringify(value)
  const tag = `"${createHash('sha1').update(body).digest('base64url')}"`
  c.header('ETag', tag)
  c.header('Cache-Control', 'no-cache')
  // compared weakly: compression marks the tag weak (W/"…") on its way out
  const held = (c.req.header('If-None-Match') ?? '').split(',').map((t) => t.trim().replace(/^W\//, ''))
  if (held.includes(tag)) return c.body(null, 304)
  return c.body(body, 200, { 'Content-Type': 'application/json; charset=UTF-8' })
}

/** Keep absolute host paths out of anything a client can read. */
function scrub(message: string): string {
  return message.split(repoRoot() + '/').join('').split(repoRoot()).join('.')
}

/** True when a repo-relative path stays inside the repository. */
function insideRepo(path: string): boolean {
  if (isAbsolute(path)) return false
  const norm = normalize(path)
  return !norm.startsWith('..') && !norm.split('/').includes('..')
}

export function startServer(opts: { port: number; host: string; clientDir: string; base: string | null; config?: string }) {
  const app = createApp(opts)
  return new Promise<number>((resolve) => {
    serve({ fetch: app.fetch, port: opts.port, hostname: opts.host }, (info) => resolve(info.port))
  })
}

/**
 * A port already in use is an everyday mistake, not a crash. The server library
 * throws its listen error before a handler can be attached, so check first.
 */
export function portInUse(port: number, host: string): Promise<boolean> {
  if (!port) return Promise.resolve(false) // 0 means "any free port"
  return new Promise((resolve) => {
    const probe = createServer()
    probe.once('error', (e: NodeJS.ErrnoException) => resolve(e.code === 'EADDRINUSE'))
    probe.once('listening', () => probe.close(() => resolve(false)))
    probe.listen(port, host)
  })
}
