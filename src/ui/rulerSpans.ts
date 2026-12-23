import type { FileDiffMetadata, SelectionSide } from '@pierre/diffs'

/** Where things sit in one file, by line number on each side: what the overview ruler marks. */

export type Kind = 'add' | 'del' | 'match' | 'comment' | 'error' | 'warning'
export interface Span { side: SelectionSide; from: number; to: number; kind: Kind }

/** at most this many selection-match marks: past it the strip is solid anyway */
const MAX_MATCHES = 400

/** Every changed run in the file, by line number on its own side. */
export function changeSpans(file: FileDiffMetadata): Span[] {
  const out: Span[] = []
  for (const h of file.hunks) {
    let a = h.additionStart
    let d = h.deletionStart
    for (const c of h.hunkContent) {
      if (c.type === 'context') {
        a += c.lines
        d += c.lines
        continue
      }
      if (c.deletions) out.push({ side: 'deletions', from: d, to: d + c.deletions - 1, kind: 'del' })
      if (c.additions) out.push({ side: 'additions', from: a, to: a + c.additions - 1, kind: 'add' })
      a += c.additions
      d += c.deletions
    }
  }
  return out
}

/** One change: its first line, and the lines it covers on each side it touches. */
export interface Change { side: SelectionSide; line: number; runs: { side: SelectionSide; from: number; to: number }[] }

/**
 * Every change with its first line, in reading order: where n and p stop. A change
 * that replaces lines starts at the first one it removes, which is its top row.
 * In split view both sides start on that row, and it is the new one c is about.
 */
export function changeBlocks(file: FileDiffMetadata, split = false): Change[] {
  const out: Change[] = []
  for (const h of file.hunks) {
    let a = h.additionStart
    let d = h.deletionStart
    for (const c of h.hunkContent) {
      if (c.type === 'context') {
        a += c.lines
        d += c.lines
        continue
      }
      const runs: Change['runs'] = []
      if (c.deletions) runs.push({ side: 'deletions', from: d, to: d + c.deletions - 1 })
      if (c.additions) runs.push({ side: 'additions', from: a, to: a + c.additions - 1 })
      const first = split ? runs[runs.length - 1] : runs[0]
      out.push({ side: first.side, line: first.from, runs })
      a += c.additions
      d += c.deletions
    }
  }
  return out
}

/** Line number of each entry in one side's line array: a partial diff holds only its hunks' lines. */
export function lineNumbers(file: FileDiffMetadata, side: SelectionSide): number[] {
  const lines = side === 'additions' ? file.additionLines : file.deletionLines
  if (!file.isPartial) return lines.map((_, i) => i + 1)
  const out: number[] = []
  for (const h of file.hunks) {
    const start = side === 'additions' ? h.additionStart : h.deletionStart
    const base = side === 'additions' ? h.additionLineIndex : h.deletionLineIndex
    const count = side === 'additions' ? h.additionCount : h.deletionCount
    for (let i = 0; i < count; i++) out[base + i] = start + i
  }
  return out
}

export function matchSpans(file: FileDiffMetadata, text: string): Span[] {
  const out: Span[] = []
  for (const side of ['additions', 'deletions'] as const) {
    const lines = side === 'additions' ? file.additionLines : file.deletionLines
    const numbers = lineNumbers(file, side)
    lines.forEach((l, i) => {
      if (out.length < MAX_MATCHES && numbers[i] && l?.includes(text)) out.push({ side, from: numbers[i], to: numbers[i], kind: 'match' })
    })
  }
  return out
}
