import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, realpathSync, statSync, unlinkSync } from 'node:fs'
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
    const err = e as { stderr?: Buffer | string; message?: string }
    const detail = String(err.stderr ?? err.message ?? '').trim().split('\n')[0]
    throw new GitError(detail || `git ${args[0]} failed`, args)
  }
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

export const repoRoot = () => git(['rev-parse', '--show-toplevel']).trim()
export const gitDir = () => git(['rev-parse', '--absolute-git-dir']).trim()
/** the main repository's git dir, the same for every worktree of it */
export const commonDir = () => git(['rev-parse', '--path-format=absolute', '--git-common-dir']).trim()
export const repoName = () => basename(repoRoot())
export function branch(): string {
  try {
    return git(['rev-parse', '--abbrev-ref', 'HEAD']).trim()
  } catch {
    return ''
  }
}

/** Commits in base..HEAD (or A..B when base already contains '..'), newest first. */
export function listCommits(base: string): Commit[] {
  const range = base.includes('..') ? base : `${base}..HEAD`
  const out = git(['log', '--format=%H%x00%h%x00%an%x00%at%x00%s', '--end-of-options', range]).trim()
  if (!out) return []
  return out.split('\n').map((l) => {
    const [sha, short, author, date, subject] = l.split('\0')
    return { sha, short, author, date: Number(date) * 1000, subject }
  })
}

/** Diff for one commit. */
export function commitDiff(sha: string, exclude?: string[]): string {
  const paths = excludeArgs(exclude)
  // revisions come from the request: --end-of-options keeps "--output=…" a revision, not a flag
  // -m --first-parent: a merge otherwise prints a combined diff, which is empty when it merged cleanly
  return git(['show', '--format=', '-p', '-m', '--first-parent', ...DIFF_FLAGS, '--end-of-options', sha, ...(paths.length ? ['--', ...paths] : [])])
}

/** The old side of the range diff: where the branch left base, or HEAD without one. */
export const rangeFrom = (base: string | null) => (base ? git(['merge-base', '--end-of-options', base, 'HEAD']).trim() : 'HEAD')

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
export function rangeEnds(range: string): { from: string; to: string } {
  const [a, b] = range.split(/\.{2,3}/)
  const to = b || 'HEAD'
  return { from: git(['merge-base', '--end-of-options', a || 'HEAD', to]).trim(), to }
}

export function rangeDiff(base: string | null, exclude?: string[]): string {
  const paths = excludeArgs(exclude)
  const sep = paths.length ? ['--', ...paths] : []
  if (base && base.includes('..')) {
    const { from, to } = rangeEnds(base)
    return git(['diff', ...DIFF_FLAGS, '--end-of-options', from, to, ...sep])
  }
  const from = rangeFrom(base)
  const patch = git(['diff', ...DIFF_FLAGS, '--end-of-options', from, ...sep])
  const untracked = untrackedDiff(exclude)
  return untracked ? `${patch}\n${untracked}` : patch
}

const OID = /^[0-9a-f]{4,64}$/

/**
 * Who last touched one line, at a revision or (rev null) in the worktree.
 * Null when git cannot blame it: an untracked file, a line past the end.
 */
export function blameLine(path: string, line: number, rev: string | null): Blame | null {
  // blame takes no --end-of-options on older git: refuse a revision that would read as a flag
  if (rev?.startsWith('-')) return null
  try {
    const out = git(['-C', repoRoot(), 'blame', '--porcelain', '-L', `${line},${line}`, ...(rev ? [rev] : []), '--', path])
    const [head, ...rest] = out.split('\n')
    const sha = head.split(' ')[0]
    const field = (k: string) => rest.find((l) => l.startsWith(`${k} `))?.slice(k.length + 1) ?? ''
    return { sha, author: field('author'), time: Number(field('author-time')), summary: field('summary'), uncommitted: /^0+$/.test(sha) }
  } catch {
    return null
  }
}

/** Contents of a git blob, or null when the object is not in the database. */
export function blobContent(oid: string): string | null {
  if (!OID.test(oid) || /^0+$/.test(oid)) return null
  try {
    return git(['cat-file', 'blob', oid])
  } catch {
    return null
  }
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
export function listRefs(): string[] {
  const out = git(['for-each-ref', '--format=%(refname:short)', '--sort=-committerdate', 'refs/heads', 'refs/remotes'])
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

function untrackedDiff(exclude?: string[]): string {
  const root = repoRoot()
  const files = git(['ls-files', '--others', '--exclude-standard', ...(excludeArgs(exclude).length ? ['--', ...excludeArgs(exclude)] : [])]).trim()
  if (!files) return ''
  return files
    .split('\n')
    // an untracked folder without its own .gitignore drags in its dependencies: thousands of files nobody reviews
    .filter((file) => !/(^|\/)node_modules\//.test(file))
    .map((file) => {
      const abs = join(root, file)
      try {
        const st = statSync(abs)
        if (!st.isFile()) return ''
        const binary = (id: string) => [`diff --git a/${file} b/${file}`, 'new file mode 100644', `index 0000000..${id}`, `Binary files /dev/null and b/${file} differ`].join('\n')
        // a bundle or an archive this size is not read line by line, and inlining it can make the patch too big to load.
        // Not read at all, this runs on every poll: size and mtime stand in for the content as its version.
        if (st.size > UNTRACKED_MAX) return binary(createHash('sha1').update(`${st.size}:${st.mtimeMs}`).digest('hex').slice(0, 12))
        const buf = readFileSync(abs)
        if (buf.subarray(0, 8192).includes(0)) return binary(blobId(buf))
        const head = [`diff --git a/${file} b/${file}`, 'new file mode 100644', `index 0000000..${blobId(buf)}`]
        const lines = buf.toString('utf-8').split('\n')
        if (lines.at(-1) === '') lines.pop()
        return [...head, '--- /dev/null', `+++ b/${file}`, `@@ -0,0 +1,${lines.length} @@`, ...lines.map((l) => `+${l}`)].join('\n')
      } catch {
        return ''
      }
    })
    .filter(Boolean)
    .join('\n')
}

/** Read a worktree file, refusing paths that escape the repo. Returns null when missing/binary. */
export function readWorktreeFile(path: string): string | null {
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
    const buf = readFileSync(real)
    return buf.subarray(0, 8192).includes(0) ? null : buf.toString('utf-8')
  } catch {
    return null
  }
}

/**
 * Hash the whole worktree (tracked + untracked, minus ignored) as a git tree
 * object without touching the real index. Cheap way to remember "what I
 * reviewed" so the next round can show only what changed since.
 */
export function worktreeTree(): string {
  mkdirSync(join(gitDir(), 'lods'), { recursive: true })
  const tmp = join(gitDir(), 'lods', `index-${process.pid}`)
  const env = { ...process.env, GIT_INDEX_FILE: tmp }
  try {
    execFileSync('git', ['read-tree', 'HEAD'], { env, stdio: 'pipe' })
    execFileSync('git', ['add', '-A'], { env, stdio: 'pipe', cwd: repoRoot() })
    return execFileSync('git', ['write-tree'], { env, encoding: 'utf-8', stdio: 'pipe' }).trim()
  } finally {
    try {
      unlinkSync(tmp)
    } catch {
      /* not created */
    }
  }
}

/** Diff between a remembered tree and either another tree or the worktree now. */
export function treeDiff(from: string, to?: string, exclude?: string[]): string {
  const paths = excludeArgs(exclude)
  return git(['diff', ...DIFF_FLAGS, from, to ?? worktreeTree(), ...(paths.length ? ['--', ...paths] : [])])
}
