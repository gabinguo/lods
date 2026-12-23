import type { Comment } from '../types'

type Spot = Pick<Comment, 'id' | 'filePath' | 'lineNumber'>

/**
 * The comment ] or [ goes to: from the one it is on while that is in the file
 * being read, or else from the line being read, this file's own before another's. `all` is every comment in
 * reading order, `open` the ones it stops at; past the last it starts over.
 */
export function walkComments<C extends Spot>(all: C[], open: C[], d: 1 | -1, last: string | null, at: { files: string[]; path: string | null; line: number }): C | undefined {
  const file = at.path ? at.files.indexOf(at.path) : -1
  const cur = all.findIndex((c) => c.id === last && c.filePath === at.path)
  const after = (c: C) => {
    if (cur >= 0) return all.indexOf(c) - cur
    // a comment on the very line being read is ahead, not behind
    return at.files.indexOf(c.filePath) - file || (c.lineNumber >= at.line ? 1 : -1)
  }
  const here = cur < 0 ? open.filter((c) => c.filePath === at.path) : []
  const pool = here.length ? here : open
  return d === 1 ? pool.find((c) => after(c) > 0) ?? pool[0] : pool.findLast((c) => after(c) < 0) ?? pool.at(-1)
}
