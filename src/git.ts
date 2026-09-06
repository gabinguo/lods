import { execFileSync } from 'node:child_process'
import { readFileSync, statSync } from 'node:fs'
import { basename, join } from 'node:path'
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
