import type { FileDiffMetadata } from '@pierre/diffs'
import type { Block, Cursor } from './hunkNav'
import type { Change } from './rulerSpans'

/** What a comment is about: lines of one side. Line 0 is the file as a whole. */
export interface Lines { side: 'additions' | 'deletions'; lineNumber: number; startLine?: number }

/** more than this is no longer one thing to say something about */
const LONG = 50

/**
 * The lines c means at this cursor. Lines picked by hand are those lines. A
 * cursor n or p set stands for its whole change, and of code that was replaced
 * the comment is about what stands there now: the old lines are gone from the
 * file an agent opens. A very long change is about one line of it.
 */
export function commentPlace(blocks: Change[], at: Cursor): Lines {
  if (at.from !== undefined) return span(at.side, at.from, at.line)
  const on = blocks.flatMap((b) => b.runs.filter((r) => r.side === at.side && at.line >= r.from && at.line <= r.to).map((own) => ({ own, runs: b.runs })))[0]
  if (!on) return { side: at.side, lineNumber: at.line }
  const run = on.runs.find((r) => r.side === 'additions') ?? on.own
  if (run.to - run.from < LONG) return span(run.side, run.from, run.to)
  return { side: run.side, lineNumber: Math.min(run.to, run.from + at.line - on.own.from) }
}

export function span(side: Lines['side'], a: number, b: number): Lines {
  return a === b ? { side, lineNumber: a } : { side, lineNumber: Math.max(a, b), startLine: Math.min(a, b) }
}

/** One line of a file as it reads down the page, by its number on each side it is on. */
export interface Stop {
  additions?: number
  deletions?: number
  /** between the hunks, where it may be folded away */
  gap?: true
}

/** Every line of the file, top to bottom, what a change removes before what it adds. */
export function lineStops(file: FileDiffMetadata): Stop[] {
  const out: Stop[] = []
  let a = 1
  let d = 1
  const both = (n: number, gap?: true) => {
    for (; n > 0; n--) out.push({ additions: a++, deletions: d++, gap })
  }
  for (const h of file.hunks) {
    // a side with no lines in the hunk is numbered by the line before it
    const start = h.additionStart + (h.additionCount ? 0 : 1)
    if (!file.isPartial) both(start - a, true)
    a = start
    d = h.deletionStart + (h.deletionCount ? 0 : 1)
    for (const c of h.hunkContent) {
      if (c.type === 'context') both(c.lines)
      else {
        for (let i = 0; i < c.deletions; i++) out.push({ deletions: d++ })
        for (let i = 0; i < c.additions; i++) out.push({ additions: a++ })
      }
    }
  }
  if (!file.isPartial && file.hunks.length) both(file.additionLines.length - a + 1, true)
  return out
}

/**
 * The line above or below this one, over any fold between them. Growing a range
 * keeps to the side it began on. `topAt` is the renderer's place for a line: it
 * gives every line in a fold the place of the fold's bar, which is how they are told.
 */
export function nextLine(stops: Stop[], at: Block, d: 1 | -1, grow: boolean, topAt: (b: Block) => number | undefined): Block | null {
  const blockOf = (s: Stop): Block | null => {
    const side = grow ? at.side : s.additions ? 'additions' : 'deletions'
    return s[side] ? { side, line: s[side]! } : null
  }
  const top = (i: number) => (stops[i]?.gap ? topAt({ side: 'additions', line: stops[i].additions! }) : undefined)
  let i = stops.findIndex((s) => s[at.side] === at.line)
  if (i < 0) return null
  for (i += d; stops[i]; i += d) {
    const fold = top(i)
    if (fold !== undefined && top(i + d) === fold) {
      let [inside, out] = [0, d === 1 ? stops.length - i : i + 1]
      while (out - inside > 1) {
        const mid = (inside + out) >> 1
        if (top(i + d * mid) === fold) inside = mid
        else out = mid
      }
      i += d * inside
      continue
    }
    const b = blockOf(stops[i])
    if (b) return b
  }
  return null
}
