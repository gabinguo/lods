import type { FileDiffMetadata } from '@pierre/diffs'
import { hunkRange, inHunk, sideLines } from './anchor'
import type { Block } from './hunkNav'
import { around, lineNow } from './lineNow'
import { fileKey } from './viewed'

/** Where the reader is in a file: a line, how far down the view it sits, and the cursor. */
export interface Place {
  at: Block
  offset: number
  cursor: Block | null
  /** the version these lines are numbered in; without it the numbers are taken as they are */
  file?: FileDiffMetadata
}

/** how far from a line that is gone to look for one that is still there */
const REACH = 40

/** The line of `to` that shows what line `b` of `from` did, or the nearest one it has. */
export function moved(from: FileDiffMetadata | undefined, to: FileDiffMetadata, b: Block): Block {
  let { line } = b
  const now = sideLines(to, b.side).slice(1) as string[]
  if (from && fileKey(from) !== fileKey(to)) {
    const was = sideLines(from, b.side).slice(1) as string[]
    // a line rewritten in place is found by the ones around it
    find: for (let d = 0; d <= REACH; d++) {
      for (const l of d ? [b.line - d, b.line + d] : [b.line]) {
        if (!/\w/.test(was[l - 1] ?? '')) continue
        const at = lineNow(now, l, around(was, l))
        if (!at) continue
        line = at + b.line - l
        break find
      }
    }
  }
  line = Math.max(1, Math.min(line, now.length))
  if (!to.isPartial || inHunk(to, { side: b.side, lineNumber: line })) return { side: b.side, line }
  // a hunk-only file has no rows between its hunks
  const edges = to.hunks.flatMap((h) => {
    const [start, count] = hunkRange(h, b.side)
    return count ? [start, start + count - 1] : []
  })
  return { side: b.side, line: edges.reduce((a, e) => (Math.abs(e - line) < Math.abs(a - line) ? e : a), edges[0] ?? line) }
}

/** The page a reload comes back to. */
export interface SavedPage {
  view: string
  path: string
  /** it was opened though it is held back for its size, and with every line shown */
  open: boolean
  whole: boolean
  place: Place | null
}

const KEY = 'lods:page'

export function readPage(): SavedPage | null {
  try {
    return JSON.parse(sessionStorage.getItem(KEY) ?? 'null') as SavedPage | null
  } catch {
    return null
  }
}

export function writePage(page: SavedPage) {
  try {
    // the file itself is read again from the new diff
    sessionStorage.setItem(KEY, JSON.stringify({ ...page, place: page.place && { ...page.place, file: undefined } }))
  } catch {
    // no storage: a reload starts at the top of the queue
  }
}
