import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, statSync, unlinkSync } from 'node:fs'
import { basename, join, resolve, sep } from 'node:path'
import type { Commit } from './types.js'

const MAX = 50 * 1024 * 1024
// Force plain unified diff regardless of user config (difftastic, color.ui, ...).
const DIFF_FLAGS = ['--no-ext-diff', '--no-color']

function git(args: string[]): string {
  return execFileSync('git', args, { encoding: 'utf-8', stdio: 'pipe', maxBuffer: MAX })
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
  const out = git(['log', '--format=%H%x00%h%x00%an%x00%at%x00%s', range]).trim()
  if (!out) return []
  return out.split('\n').map((l) => {
    const [sha, short, author, date, subject] = l.split('\0')
    return { sha, short, author, date: Number(date) * 1000, subject }
  })
}

/** Diff for one commit. */
export function commitDiff(sha: string): string {
  return git(['show', '--format=', '-p', ...DIFF_FLAGS, sha])
}

/**
 * Whole-range diff. With a base: base -> worktree (merge-base when base is a
 * branch, so upstream commits don't pollute the review). Without: HEAD -> worktree.
 * Untracked files are appended as synthetic "new file" patches.
 */
export function rangeDiff(base: string | null): string {
  let patch: string
  if (base && base.includes('..')) {
    patch = git(['diff', ...DIFF_FLAGS, base])
    return patch
  }
  const from = base ? git(['merge-base', base, 'HEAD']).trim() : 'HEAD'
  patch = git(['diff', ...DIFF_FLAGS, from])
  const untracked = untrackedDiff()
  return untracked ? `${patch}\n${untracked}` : patch
}

function untrackedDiff(): string {
  const root = repoRoot()
  const files = git(['ls-files', '--others', '--exclude-standard']).trim()
  if (!files) return ''
  return files
    .split('\n')
    .map((file) => {
      const abs = join(root, file)
      try {
        if (!statSync(abs).isFile()) return ''
        const buf = readFileSync(abs)
        const head = [`diff --git a/${file} b/${file}`, 'new file mode 100644', 'index 0000000..0000001']
        if (buf.subarray(0, 8192).includes(0)) {
          return [...head, `Binary files /dev/null and b/${file} differ`].join('\n')
        }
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
  try {
    const buf = readFileSync(abs)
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
  mkdirSync(join(gitDir(), 'review-lods'), { recursive: true })
  const tmp = join(gitDir(), 'review-lods', `index-${process.pid}`)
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
export function treeDiff(from: string, to?: string): string {
  return git(['diff', ...DIFF_FLAGS, from, to ?? worktreeTree()])
}
