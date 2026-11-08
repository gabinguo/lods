/**
 * Which part of a review is in front of you. A branch that touches the UI, the
 * server and the tests at once is often read one part at a time, so the
 * reviewer narrows it: folders checked in or out, plus path patterns hidden on
 * top (tests, mostly, which sit beside the code they test).
 *
 * Folder rules are `+dir` or `-dir`, and the last one that covers a path wins.
 * `toggle` drops every rule under the folder it sets, so a later rule is always
 * a deeper one: "none, then src/ui" is `['-', '+src/ui']`, and a folder that
 * appears in the diff later stays out, which is what "only the UI" meant.
 */
export interface Scope {
  rules: string[]
  hide: string[]
}

export const EMPTY_SCOPE: Scope = { rules: [], hide: [] }

/** Patterns for test code across the usual layouts. */
export const TEST_GLOBS = ['*.test.*', '*.spec.*', '*_test.*', 'test.*', 'test_*', '__tests__', 'test', 'tests']

const under = (path: string, dir: string) => dir === '' || path === dir || path.startsWith(dir + '/')

/** Whether the folder rules alone keep a path. */
export function ruled(rules: string[], path: string): boolean {
  let on = true
  for (const r of rules) if (under(path, r.slice(1))) on = r[0] === '+'
  return on
}

/** Rules after checking a folder (or file) in or out; `''` is everything. */
export function toggle(rules: string[], dir: string, on: boolean): string[] {
  const kept = rules.filter((r) => !under(r.slice(1), dir))
  return ruled(kept, dir) === on ? kept : [...kept, (on ? '+' : '-') + dir]
}

/**
 * A gitignore-flavoured glob: `*` stays inside one segment, `**` crosses them,
 * a pattern without a slash matches at any depth, and a pattern naming a
 * folder hides everything under it.
 */
export function globRe(glob: string): RegExp {
  const g = glob.replace(/^\/|\/$/g, '')
  const src = g
    .replace(/[.+^${}()|[\]\\]/g, '\\$&')
    .replace(/\*\*\/|\*\*|\*|\?/g, (m) => ({ '**/': '(?:.*/)?', '**': '.*', '*': '[^/]*', '?': '[^/]' })[m]!)
  return new RegExp(`^${g.includes('/') ? '' : '(?:.*/)?'}${src}(?:/.*)?$`)
}

/** One test for a path, compiled once per scope. */
export function scoper(scope: Scope): (path: string) => boolean {
  const hidden = scope.hide.map(globRe)
  return (path) => ruled(scope.rules, path) && !hidden.some((re) => re.test(path))
}

export const isNarrowed = (s: Scope) => s.rules.length > 0 || s.hide.length > 0
