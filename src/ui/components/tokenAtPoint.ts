import type { AnnotationSide } from '@pierre/diffs'
import { LINE_ROW, lineOf } from '../diffDom'

const WORD = /[A-Za-z0-9_$]/

/**
 * The exact symbol under the pointer.
 *
 * Highlighting groups several words into one span whenever they share a colour,
 * so `theme: ThemeChoice,` can be a single token starting at `theme`.
 * Asking the language server about the span's start then answers about the wrong
 * name. The code is monospaced, so the character under the pointer can be worked
 * out from the span's own starting offset and the width of one character.
 */
export function tokenAtPoint(hostEl: HTMLElement | null, x: number, y: number): { line: number; col: number; symbol: string; side: AnnotationSide } | null {
  const sr = hostEl?.querySelector('diffs-container')?.shadowRoot
  if (!sr) return null
  const el = (sr as unknown as { elementFromPoint(x: number, y: number): Element | null }).elementFromPoint(x, y)
  const span = el?.closest<HTMLElement>('[data-char]')
  const row = el?.closest<HTMLElement>(LINE_ROW)
  if (!span || !row) return null

  const text = span.textContent ?? ''
  const rect = span.getBoundingClientRect()
  if (!text.length || rect.width === 0) return null
  const index = Math.min(text.length - 1, Math.max(0, Math.floor((x - rect.left) / (rect.width / text.length))))
  const col = Number(span.dataset.char ?? 0) + index
  if (!WORD.test(text[index] ?? '')) return null

  // Widen to the whole identifier so the menu can name what it will look up.
  let from = index
  let to = index
  while (from > 0 && WORD.test(text[from - 1])) from--
  while (to < text.length - 1 && WORD.test(text[to + 1])) to++
  const type = row.dataset.lineType ?? ''
  return {
    line: lineOf(row),
    col,
    symbol: text.slice(from, to + 1),
    side: type.includes('deletion') ? 'deletions' : 'additions',
  }
}

