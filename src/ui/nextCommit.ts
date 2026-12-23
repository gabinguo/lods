import type { Commit } from '../types'

/**
 * The commit to read after this one: the next newer one not read yet, then the
 * oldest of those passed over, so starting at the newest still leads through
 * all of them. `commits` is newest first, as git lists them; null when none is left.
 */
export function nextCommit(commits: Commit[], current: string, read: Set<string>): Commit | null {
  const i = commits.findIndex((c) => c.sha === current)
  if (i < 0) return null
  return [...commits.slice(0, i).reverse(), ...commits.slice(i + 1).reverse()].find((c) => !read.has(c.sha)) ?? null
}
