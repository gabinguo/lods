import { execFile, execFileSync, spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, realpathSync, statSync, unlinkSync } from 'node:fs'
import { lstat, open, readFile, readlink } from 'node:fs/promises'
import { basename, join, resolve, sep } from 'node:path'
import type { Blame, Commit } from './types.js'

const MAX = 50 * 1024 * 1024
// Force plain unified diff regardless of user config (difftastic, color.ui, ...).
// `-M -C` so a moved file reads as one rename instead of a delete plus an add,
// which is the common shape of a refactor.
const DIFF_FLAGS = ['--no-ext-diff', '--no-color', '-M', '-C']

/** A git invocation that failed, carrying git's own explanation for the caller. */
export class GitError extends Error {
  constructor(message: string, readonly args: string[]) {
    super(message)
    this.name = 'GitError'
  }
}

function git(args: string[]): string {
  try {
    // quotePath off: git otherwise prints a non-ASCII path as "caf\303\251.txt", which matches no file on disk
    return execFileSync('git', ['-c', 'core.quotePath=false', ...args], { encoding: 'utf-8', stdio: 'pipe', maxBuffer: MAX })
  } catch (e) {
    throw gitError(e, args)
  }
}

function gitError(e: unknown, args: string[]): GitError {
  const err = e as { stderr?: Buffer | string; message?: string }
  const detail = String(err.stderr ?? err.message ?? '').trim().split('\n')[0]
  return new GitError(detail || `git ${args[0]} failed`, args)
}

/**
 * The same, without holding the server's one thread while git runs: a diff of
 * a large range takes a good part of a second, and every request that arrives
 * meanwhile (a hover, a comment save, the next file's contents) used to queue
 * behind it.
 */
function gitAsync(args: string[], opts: { env?: NodeJS.ProcessEnv; cwd?: string } = {}): Promise<string> {
  return new Promise((done, fail) => {
    execFile('git', ['-c', 'core.quotePath=false', ...args], { encoding: 'utf-8', maxBuffer: MAX, ...opts }, (e, stdout, stderr) =>
      e ? fail(gitError({ stderr: stderr || undefined, message: e.message }, args)) : done(stdout),
    )
  })
}

/**
 * Facts about the repository that cannot change under a running process, asked
 * of git once per working directory rather than once per use: each ask is a
 * process spawn, and some ran several times per request.
 */
const once = new Map<string, string>()
const fixed = (key: string, args: string[]) => () => {
  const k = `${process.cwd()}\0${key}`
  let v = once.get(k)
  if (v === undefined) once.set(k, (v = git(args).trim()))
  return v
}

/** Paths excluded from review (lockfiles, generated output) as git pathspecs. */
function excludeArgs(exclude?: string[]): string[] {
  return (exclude ?? []).map((glob) => `:(exclude,glob)${glob}`)
}

export function isGitRepo(): boolean {
  try {
    git(['rev-parse', '--is-inside-work-tree'])
    return true
  } catch {
    return false
  }
}

export const repoRoot = fixed('root', ['rev-parse', '--show-toplevel'])
export const gitDir = fixed('dir', ['rev-parse', '--absolute-git-dir'])
/** the main repository's git dir, the same for every worktree of it */
export const commonDir = fixed('common', ['rev-parse', '--path-format=absolute', '--git-common-dir'])
export const repoName = () => basename(repoRoot())
/**
 * The branch checked out now. Asked on every request, since a checkout happens
 * under a running server, so it reads HEAD from disk rather than spawning git:
 * "ref: refs/heads/x" is branch x, a bare id is a detached HEAD.
 */
export function branch(): string {
  try {
    const head = readFileSync(join(gitDir(), 'HEAD'), 'utf-8').trim()
    const ref = /^ref: (.+)$/.exec(head)?.[1]
    if (!ref) return 'HEAD'
    return ref.startsWith('refs/heads/') ? ref.slice('refs/heads/'.length) : ref
  } catch {
    return ''
  }
}

/** Commits in base..HEAD (or A..B when base already contains '..'), newest first. */
export async function listCommits(base: string): Promise<Commit[]> {
  const range = base.includes('..') ? base : `${base}..HEAD`
  const out = (await gitAsync(['log', '--format=%H%x00%h%x00%an%x00%at%x00%s', '--end-of-options', range])).trim()
  if (!out) return []
  return out.split('\n').map((l) => {
    const [sha, short, author, date, subject] = l.split('\0')
    return { sha, short, author, date: Number(date) * 1000, subject }
  })
}

/** Diff for one commit. */
export function commitDiff(sha: string, exclude?: string[]): Promise<string> {
  const paths = excludeArgs(exclude)
  // revisions come from the request: --end-of-options keeps "--output=…" a revision, not a flag
  // -m --first-parent: a merge otherwise prints a combined diff, which is empty when it merged cleanly
  return gitAsync(['show', '--format=', '-p', '-m', '--first-parent', ...DIFF_FLAGS, '--end-of-options', sha, ...(paths.length ? ['--', ...paths] : [])])
}

/** The old side of the range diff: where the branch left base, or HEAD without one. */
export const rangeFrom = async (base: string | null) => (base ? (await gitAsync(['merge-base', '--end-of-options', base, 'HEAD'])).trim() : 'HEAD')

/**
 * Whole-range diff. With a base: base -> worktree (merge-base when base is a
 * branch, so upstream commits don't pollute the review). Without: HEAD -> worktree.
 * Untracked files are appended as synthetic "new file" patches.
 */
/**
 * Both ends of an explicit A..B base: the old side is where B left A, the same
 * merge-base rule a single base follows, so work that landed on A since does
 * not read as B undoing it. An empty end is HEAD, as git has it.
 */
export async function rangeEnds(range: string): Promise<{ from: string; to: string }> {
  const [a, b] = range.split(/\.{2,3}/)
  const to = b || 'HEAD'
  return { from: (await gitAsync(['merge-base', '--end-of-options', a || 'HEAD', to])).trim(), to }
}

/** `large` is filled with the untracked text files listed without their content, and their size */
export async function rangeDiff(base: string | null, exclude?: string[], large: Record<string, number> = {}): Promise<string> {
  const paths = excludeArgs(exclude)
  const sep = paths.length ? ['--', ...paths] : []
  if (base && base.includes('..')) {
    const { from, to } = await rangeEnds(base)
    return gitAsync(['diff', ...DIFF_FLAGS, '--end-of-options', from, to, ...sep])
  }
  // the untracked files do not depend on where the range starts: ask for both at once
  const [patch, untracked] = await Promise.all([
    rangeFrom(base).then((from) => gitAsync(['diff', ...DIFF_FLAGS, '--end-of-options', from, ...sep])),
    untrackedDiff(exclude, large),
  ])
  return untracked ? `${patch}\n${untracked}` : patch
}

const OID = /^[0-9a-f]{4,64}$/

/**
 * Who last touched one line, at a revision or (rev null) in the worktree.
 * Null when git cannot blame it: an untracked file, a line past the end.
 */
export async function blameLine(path: string, line: number, rev: string | null): Promise<Blame | null> {
  // blame takes no --end-of-options on older git: refuse a revision that would read as a flag
  if (rev?.startsWith('-')) return null
  try {
    const out = await gitAsync(['-C', repoRoot(), 'blame', '--porcelain', '-L', `${line},${line}`, ...(rev ? [rev] : []), '--', path])
    const [head, ...rest] = out.split('\n')
    const sha = head.split(' ')[0]
    const field = (k: string) => rest.find((l) => l.startsWith(`${k} `))?.slice(k.length + 1) ?? ''
    return { sha, author: field('author'), time: Number(field('author-time')), summary: field('summary'), uncommitted: /^0+$/.test(sha) }
  } catch {
    return null
  }
}

/**
 * Many blobs from one git process. A review asks for both sides of every file
 * it shows; a `git cat-file` per side was two process spawns per file, and a
 * review of a hundred files spent seconds just starting git.
 * The map holds the text of every blob found; an id git does not have (an
 * unstaged worktree blob, whose id git computed without storing it) is absent.
 */
export function blobContents(oids: string[]): Promise<Map<string, string>> {
  const want = [...new Set(oids.filter((o) => OID.test(o) && !/^0+$/.test(o)))]
  const found = new Map<string, string>()
  if (!want.length) return Promise.resolve(found)
  return new Promise((done) => {
    const child = spawn('git', ['cat-file', '--batch'], { stdio: ['pipe', 'pipe', 'ignore'] })
    const chunks: Buffer[] = []
    child.stdout.on('data', (b: Buffer) => chunks.push(b))
    child.on('error', () => done(found))
    child.on('close', () => {
      const out = Buffer.concat(chunks)
      // each answer is "<id> <type> <size>\n<content>\n", or "<asked> missing\n"
      let at = 0
      for (const asked of want) {
        const eol = out.indexOf(10, at)
        if (eol < 0) break
        const [, type, size] = out.toString('utf-8', at, eol).split(' ')
        at = eol + 1
        if (type === 'missing' || size === undefined) continue
        const n = Number(size)
        if (type === 'blob') found.set(asked, out.toString('utf-8', at, at + n))
        at += n + 1
      }
      done(found)
    })
    child.stdin.on('error', () => {})
    child.stdin.end(want.join('\n') + '\n')
  })
}

/** One blob as it is stored, for a file that is not text; null when git does not hold it. */
export function blobBytes(oid: string): Promise<Buffer | null> {
  if (!OID.test(oid)) return Promise.resolve(null)
  return new Promise((done) => {
    execFile('git', ['cat-file', 'blob', oid], { encoding: 'buffer', maxBuffer: MAX }, (e, stdout) => done(e ? null : stdout))
  })
}

/** True when the repository tracks any file with one of these extensions. */
export function repoHasExtension(exts: string[]): boolean {
  const patterns = exts.map((e) => `*${e}`)
  try {
    return git(['ls-files', '-z', '--', ...patterns]).length > 0
  } catch {
    return false
  }
}

/** Every ref a review base could name, for the sidebar's base picker. */
export async function listRefs(): Promise<string[]> {
  const out = await gitAsync(['for-each-ref', '--format=%(refname:short)', '--sort=-committerdate', 'refs/heads', 'refs/remotes'])
  return out.trim() ? out.trim().split('\n').slice(0, 50) : []
}

/**
 * Git's own blob id for content git has never been told about. An untracked
 * file used to carry a constant here, which made every version of it look like
 * the same version — editing one could not invalidate anything downstream that
 * keys on the diff's object ids. Computing the real id costs a hash of a file
 * we have already read, and lines up with git once the file is added.
 */
const blobId = (buf: Buffer) => createHash('sha1').update(`blob ${buf.length}\0`).update(buf).digest('hex').slice(0, 12)

const UNTRACKED_MAX = 1024 * 1024

/** A path as git writes it in a patch: quoted when it holds a quote, a backslash or a control character. */
function patchPath(path: string): string {
  if (!/["\\\x00-\x1f\x7f]/.test(path)) return path
  const named: Record<string, string> = { '\n': '\\n', '\t': '\\t', '\r': '\\r', '"': '\\"', '\\': '\\\\' }
  return `"${path.replace(/["\\\x00-\x1f\x7f]/g, (ch) => named[ch] ?? `\\${ch.charCodeAt(0).toString(8).padStart(3, '0')}`)}"`
}

/** Whether a file is binary the way git decides it, from its first bytes alone. */
async function startsBinary(abs: string): Promise<boolean> {
  const file = await open(abs)
  try {
    const { buffer, bytesRead } = await file.read(Buffer.alloc(8192), 0, 8192, 0)
    return buffer.subarray(0, bytesRead).includes(0)
  } finally {
    await file.close()
  }
}

async function untrackedDiff(exclude: string[] | undefined, large: Record<string, number>): Promise<string> {
  const root = repoRoot()
  const paths = excludeArgs(exclude)
  // from the root: elsewhere git lists only what is below, by a path relative to there
  const files = (await gitAsync(['ls-files', '-z', '--others', '--exclude-standard', ...(paths.length ? ['--', ...paths] : [])], { cwd: root })).split('\0')
  const parts = await Promise.all(
    files
      // an untracked folder without its own .gitignore drags in its dependencies: thousands of files nobody reviews
      .filter((file) => file && !/(^|\/)node_modules\//.test(file))
      .map(async (file) => {
        const abs = join(root, file)
        const [a, b] = [patchPath(`a/${file}`), patchPath(`b/${file}`)]
        const head = (mode: string, id: string) => [`diff --git ${a} ${b}`, `new file mode ${mode}`, `index 0000000..${id}`]
        const added = (lines: string[]) => ['--- /dev/null', `+++ ${b}`, `@@ -0,0 +1,${lines.length} @@`, ...lines.map((l) => `+${l}`)]
        try {
          // a link is reviewed as git stores it, the path it points to, whether or not that exists
          const st = await lstat(abs)
          if (st.isSymbolicLink()) {
            const to = await readlink(abs)
            return [...head('120000', blobId(Buffer.from(to))), ...added(to.split('\n')), '\\ No newline at end of file'].join('\n')
          }
          if (!st.isFile()) return ''
          const binary = (id: string) => [...head('100644', id), `Binary files /dev/null and ${b} differ`].join('\n')
          // a bundle or an archive this size is not read line by line, and inlining it can make the patch too big to load.
          // Not read through at all, this runs on every poll: size and mtime stand in for the content as its version.
          if (st.size > UNTRACKED_MAX) {
            if (!(await startsBinary(abs))) large[file] = st.size
            return binary(createHash('sha1').update(`${st.size}:${st.mtimeMs}`).digest('hex').slice(0, 12))
          }
          const buf = await readFile(abs)
          if (buf.subarray(0, 8192).includes(0)) return binary(blobId(buf))
          const lines = buf.toString('utf-8').split('\n')
          if (lines.at(-1) === '') lines.pop()
          // git prints no hunk for an empty file
          return [...head('100644', blobId(buf)), ...(lines.length ? added(lines) : [])].join('\n')
        } catch {
          return ''
        }
      }),
  )
  return parts.filter(Boolean).map((p) => `${p}\n`).join('')
}

/** Every file in the worktree that git tracks or would, by path: the whole project, not only what changed. */
export async function listFiles(): Promise<string[]> {
  const list = (args: string[]) => gitAsync(['ls-files', '-z', ...args], { cwd: repoRoot() }).then((s) => s.split('\0').filter(Boolean))
  const [tracked, untracked, deleted] = await Promise.all([list(['--cached']), list(['--others', '--exclude-standard']), list(['--deleted'])])
  // a file with a merge conflict is listed once per side of it; and an untracked
  // node_modules is nobody's project, the same as in the diff
  const paths = new Set([...tracked, ...untracked.filter((f) => !/(^|\/)node_modules\//.test(f))])
  for (const d of deleted) paths.delete(d)
  return [...paths].sort()
}

/** A worktree file's bytes, refusing paths that escape the repo. Returns null when missing. */
export function readWorktreeBytes(path: string): Buffer | null {
  const root = repoRoot()
  const abs = resolve(root, path)
  if (!abs.startsWith(root + sep) && abs !== root) return null
  // git's own directory is not review material, and its config can hold a remote's credentials
  if (abs.slice(root.length + 1).split(sep)[0] === '.git') return null
  try {
    // a committed symlink passes the check above and points anywhere; check where it lands
    const real = realpathSync(abs)
    const realRoot = realpathSync(root)
    if (!real.startsWith(realRoot + sep)) return null
    return readFileSync(real)
  } catch {
    return null
  }
}

/** The same as text. Returns null when missing/binary. */
export function readWorktreeFile(path: string): string | null {
  const buf = readWorktreeBytes(path)
  return !buf || buf.subarray(0, 8192).includes(0) ? null : buf.toString('utf-8')
}

/**
 * Hash the whole worktree (tracked + untracked, minus ignored) as a git tree
 * object without touching the real index. Cheap way to remember "what I
 * reviewed" so the next round can show only what changed since.
 */
export async function worktreeTree(): Promise<string> {
  mkdirSync(join(gitDir(), 'lods'), { recursive: true })
  // one index per call, not per process: two rounds of the diff can be read at once now
  const tmp = join(gitDir(), 'lods', `index-${process.pid}-${++indexes}`)
  const env = { ...process.env, GIT_INDEX_FILE: tmp }
  try {
    await gitAsync(['read-tree', 'HEAD'], { env })
    await gitAsync(['add', '-A'], { env, cwd: repoRoot() })
    return (await gitAsync(['write-tree'], { env })).trim()
  } finally {
    try {
      unlinkSync(tmp)
    } catch {
      /* not created */
    }
  }
}
let indexes = 0

/** Diff between a remembered tree and either another tree or the worktree now. */
export async function treeDiff(from: string, to?: string, exclude?: string[]): Promise<string> {
  const paths = excludeArgs(exclude)
  return gitAsync(['diff', ...DIFF_FLAGS, from, to ?? (await worktreeTree()), ...(paths.length ? ['--', ...paths] : [])])
}
