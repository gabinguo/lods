import type { FileDiffMetadata } from '@pierre/diffs'
import type { Comment } from '../types'
import { bare } from './lineNow'

/**
 * Where a comment sits now. It is stored at the line it was written on, and the
 * file moves under it: an agent's edit above it, a rename, another base. The
 * stored place is never rewritten; what the page draws is a copy, put where its
 * code is today, or marked outdated when that code is gone.
 */
export type Placed = Comment & { outdated?: true }

type Side = Comment['side']
type Lines = (string | undefined)[]

const CONTEXT = 3

/** where a hunk starts on one side, and how many lines of it it prints */
export const hunkRange = (h: FileDiffMetadata['hunks'][number], side: Side) =>
  side === 'additions' ? [h.additionStart, h.additionCount] : [h.deletionStart, h.deletionCount]

/** Whether every line of the file is here: rebuilt whole, or with one version alone, which its hunks print in full. */
export const hasAllLines = (f: FileDiffMetadata) => !f.isPartial || f.type === 'new' || f.type === 'deleted'

/** One side's lines, by line number. A hunk-only file has gaps where it holds no text. */
export function sideLines(file: FileDiffMetadata, side: Side): Lines {
  const text = (side === 'additions' ? file.additionLines : file.deletionLines).map((l) => (l === undefined ? l : bare(l)))
  if (!file.isPartial) return [undefined, ...text]
  const out: Lines = []
  for (const h of file.hunks) {
    const [start, count] = hunkRange(h, side)
    const at = side === 'additions' ? h.additionLineIndex : h.deletionLineIndex
    for (let i = 0; i < count; i++) out[start + i] = text[at + i]
  }
  return out
}

/** Whether these are the two versions a hunk-only file was cut from. */
export function matches(part: FileDiffMetadata, whole: { old: string; new: string }): boolean {
  // a newline at the very end starts no line
  const count = (s: string) => s.replace(/\n$/, '').split('\n').length - (s ? 0 : 1)
  const grown = part.hunks.reduce((n, h) => n + h.additionCount - h.deletionCount, 0)
  if (count(whole.new) - count(whole.old) !== grown) return false
  const now = whole.new.split('\n')
  // the end of a line is git's to rewrite (autocrlf), so it is not compared
  return sideLines(part, 'additions').every((l, n) => l?.trimEnd() === now[n - 1]?.trimEnd())
}

/** What a new comment keeps of its code: the lines it covers, and the few around them that tell it from another copy of the same lines. */
export function quote(file: FileDiffMetadata, side: Side, from: number, to: number): { lineContent: string; context: NonNullable<Comment['context']> } {
  const lines = sideLines(file, side)
  const run = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => lines[a + i])
  const known = (l: Lines) => l.filter((x): x is string => x !== undefined)
  return {
    lineContent: run(from, to).map((l) => l ?? '').join('\n'),
    context: { before: known(run(from - CONTEXT, from - 1)), after: known(run(to + 1, to + CONTEXT)) },
  }
}

/** Is this comment's line inside a hunk this file prints? A hunk header covers every line it shows on each side, context included. */
export const inHunk = (f: FileDiffMetadata, c: Pick<Comment, 'lineNumber' | 'side'>) =>
  c.lineNumber === 0 ||
  f.hunks.some((h) => {
    const [start, count] = hunkRange(h, c.side)
    return c.lineNumber >= start && c.lineNumber < start + count
  })

// indentation is not what a comment is about: code wrapped in an if is still that code
const same = (a: string | undefined, b: string) => a !== undefined && a.trim() === b.trim()
const written = (l: string[]) => l.filter((x) => x.trim()).length

/** how many lines of `want` run on from line `at`, going up or down; blank ones carry the run on but prove nothing */
function runOn(lines: Lines, at: number, want: string[], dir: 1 | -1): number {
  const out = dir === 1 ? want : [...want].reverse()
  let n = 0
  for (let i = 0; i < out.length && same(lines[at + dir * i], out[i]); i++) if (out[i].trim()) n++
  return n
}

/** the one line where most of `want` runs on; null when nothing does, or two places do equally */
function only(lines: Lines, want: string[], dir: 1 | -1): number | null {
  let best = Math.max(1, Math.min(2, written(want))) - 1
  let at: number | null = null
  for (let n = 1; n <= lines.length; n++) {
    const score = runOn(lines, n, want, dir)
    if (score > best) [best, at] = [score, n]
    else if (score === best) at = null
  }
  return at
}

/** The place the code around a comment still frames, now that the code itself is gone: what was written in its stead, or the line above the gap. */
function gap(c: Pick<Comment, 'context'>, lines: Lines, span: number): Pick<Comment, 'lineNumber' | 'startLine'> | null {
  if (!c.context) return null
  const above = only(lines, c.context.before, -1)
  const below = only(lines, c.context.after, 1)
  if (above === null) return below === null ? null : { lineNumber: Math.max(1, below - 1), startLine: undefined }
  if (below !== null && below > above && below - above < span + 20) {
    const [first, last] = [above + 1, below - 1]
    return { lineNumber: last, startLine: first < last ? first : undefined }
  }
  return { lineNumber: above, startLine: undefined }
}

/**
 * Put a comment where its code is. `whole` says these are all the lines there
 * are, so a miss means gone rather than not loaded.
 *
 * The same lines can stand in a file many times over, and a thread on the wrong
 * copy misleads more than one marked outdated: the lines around it choose
 * between copies, and a line as common as a closing brace needs them to agree.
 */
export function locate<C extends Pick<Comment, 'lineNumber' | 'startLine' | 'lineContent' | 'context'>>(c: C, lines: Lines, whole: boolean): C & { outdated?: true } {
  if (!c.lineNumber) return c
  const from = c.startLine ?? c.lineNumber
  const span = c.lineNumber - from + 1
  const block = c.lineContent.split(/\r?\n/)
  if (block.length === span + 1 && !block.at(-1)) block.pop()
  // posted by a script without its code, or with some other extract of it: there is nothing to look for
  if (block.length !== span || (!c.lineContent.trim() && !c.context)) return c

  const near = c.context ? written(c.context.before) + written(c.context.after) : 0
  const found: { at: number; score: number }[] = []
  for (let n = 1; n + span <= lines.length; n++) {
    if (!block.every((l, i) => same(lines[n + i], l))) continue
    found.push({ at: n, score: c.context ? runOn(lines, n - 1, c.context.before, -1) + runOn(lines, n + span, c.context.after, 1) : 0 })
  }
  const best = Math.max(...found.map((f) => f.score))
  const top = found.filter((f) => f.score === best).map((f) => f.at)
  const exact = top.filter((n) => block.every((l, i) => lines[n + i] === l))
  const at = top.includes(from) ? from : top.length === 1 ? top[0] : exact.length === 1 ? exact[0] : null
  const telling = c.lineContent.replace(/\s/g, '').length >= 12
  const need = telling ? 0 : near ? Math.min(at === from ? 1 : 2, near) : 0
  if (at !== null && best >= need && (at === from || telling || near || /\w/.test(c.lineContent)))
    return at === from ? c : { ...c, lineNumber: at + span - 1, ...(c.startLine ? { startLine: at } : {}) }
  // its own line has not been loaded: not a word against it until the whole file is here
  if (!whole && lines[from] === undefined) return c
  // a file cut shorter than that has no such row to draw it on; one left with no lines has only its top
  const last = Math.max(0, lines.length - 1)
  const place = gap(c, lines, span) ?? (whole && c.lineNumber > last ? { lineNumber: last, startLine: undefined } : null)
  return { ...c, ...place, outdated: true }
}

// the views whose new side is the working tree
const live = (view: string) => view === 'all' || /^since(:\d+)?$/.test(view)

/** Whether a comment written in one view belongs in another: a round shows the same new side as the whole change. */
export const shownIn = (c: Comment, view: string) =>
  c.commit === view || (live(c.commit) && live(view) && (c.side === 'additions' || c.lineNumber === 0))
