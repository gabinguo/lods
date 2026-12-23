import type { AnnotationSide } from '@pierre/diffs'
import { LINE_ROW, lineOf } from '../diffDom'

const WORD = /[A-Za-z0-9_$]/

/** how far into the span's text the character drawn at this point is, or -1 */
function charAt(span: HTMLElement, x: number, y: number): number {
  const walker = document.createTreeWalker(span, NodeFilter.SHOW_TEXT)
  const box = document.createRange()
  let before = 0
  while (walker.nextNode()) {
    const node = walker.currentNode as Text
    for (let i = 0; i < node.data.length; i++) {
      box.setStart(node, i)
      box.setEnd(node, i + 1)
      const r = box.getBoundingClientRect()
      if (x >= r.left && x < r.right && y >= r.top - 4 && y <= r.bottom + 4) return before + i
    }
    before += node.data.length
  }
  return -1
}

/**
 * The exact symbol under the pointer.
 *
 * Highlighting groups several words into one span whenever they share a colour,
 * so `theme: ThemeChoice,` can be a single token starting at `theme`.
 * Asking the language server about the span's start then answers about the wrong
 * name. A line whose colours have not arrived yet is one span from end to end,
 * which may hold tabs or wrap, so the character is found by its own box.
 */
export function tokenAtPoint(hostEl: HTMLElement | null, x: number, y: number): { line: number; col: number; symbol: string; side: AnnotationSide } | null {
  const sr = hostEl?.querySelector('diffs-container')?.shadowRoot
  if (!sr) return null
  const el = (sr as unknown as { elementFromPoint(x: number, y: number): Element | null }).elementFromPoint(x, y)
  const span = el?.closest<HTMLElement>('[data-char]')
  const row = el?.closest<HTMLElement>(LINE_ROW)
  if (!span || !row) return null

  const text = span.textContent ?? ''
  const index = charAt(span, x, y)
  if (index < 0) return null
  const col = Number(span.dataset.char ?? 0) + index
  if (!WORD.test(text[index] ?? '')) return null

  // Widen to the whole identifier so the menu can name what it will look up.
  let from = index
  let to = index
  while (from > 0 && WORD.test(text[from - 1])) from--
  while (to < text.length - 1 && WORD.test(text[to + 1])) to++
  const type = row.dataset.lineType ?? ''
  // an unchanged line in split view's left column carries its old number: it is the new side's line all the same
  const kept = type.startsWith('context') && !!row.closest('[data-deletions]')
  return {
    line: kept ? Number(row.dataset.altLine ?? 0) : lineOf(row),
    col,
    symbol: text.slice(from, to + 1),
    side: type.includes('deletion') ? 'deletions' : 'additions',
  }
}

