/**
 * Find in one file, the way an editor's Cmd+F does. The renderer only paints
 * the rows near the viewport, so counting and stepping run over the diff's own
 * data — every line the diff shows — and only the painting reads the DOM.
 */
import type { FileDiffMetadata } from '@pierre/diffs'
import { rangesIn } from './selectionMatches'

export type Side = 'additions' | 'deletions'
/** one occurrence: the line it sits on, and which occurrence on that line it is */
export interface Hit {
  side: Side
  line: number
  nth: number
  /** an unchanged line between hunks: only on screen once the whole file is shown */
  gap?: boolean
}

export function searchFile(file: FileDiffMetadata, term: string, matchCase: boolean): Hit[] {
  if (!term) return []
  const needle = matchCase ? term : term.toLowerCase()
  const out: Hit[] = []
  const scan = (side: Side, text: string | undefined, line: number, gap = false) => {
    const hay = (matchCase ? text ?? '' : (text ?? '').toLowerCase()).replace(/\r?\n$/, '')
    let nth = 0
    for (let i = hay.indexOf(needle); i !== -1; i = hay.indexOf(needle, i + needle.length)) {
      out.push(gap ? { side, line, nth: nth++, gap } : { side, line, nth: nth++ })
    }
  }
  // a whole-file diff holds every new-side line, so the unchanged runs between
  // hunks can be searched too; a hunk-only diff has nothing there to search
  let next = 1
  const gapTo = (end: number) => {
    if (file.isPartial) return
    for (; next < end; next++) scan('additions', file.additionLines[next - 1], next, true)
  }
  for (const h of file.hunks) {
    gapTo(h.additionStart)
    next = Math.max(next, h.additionStart + h.additionCount)
    for (const b of h.hunkContent) {
      const add = h.additionStart + b.additionLineIndex - h.additionLineIndex
      const del = h.deletionStart + b.deletionLineIndex - h.deletionLineIndex
      if (b.type === 'context') {
        // shown once in unified view; counted on the new side, as the renderer numbers it
        for (let k = 0; k < b.lines; k++) scan('additions', file.additionLines[b.additionLineIndex + k], add + k)
      } else {
        for (let k = 0; k < b.deletions; k++) scan('deletions', file.deletionLines[b.deletionLineIndex + k], del + k)
        for (let k = 0; k < b.additions; k++) scan('additions', file.additionLines[b.additionLineIndex + k], add + k)
      }
    }
  }
  gapTo(file.additionLines.length + 1)
  return out
}

/** The same for a file that is not a diff, as the Reference panel shows it. */
export function searchText(text: string, term: string, matchCase: boolean): Hit[] {
  if (!term) return []
  const fold = (s: string) => (matchCase ? s : s.toLowerCase())
  return fold(text).split('\n').flatMap((l, i) =>
    Array.from({ length: l.split(fold(term)).length - 1 }, (_, nth) => ({ side: 'additions' as const, line: i + 1, nth })))
}

interface Row { el: HTMLElement; add: number | null; del: number | null; copy: boolean }

/**
 * The painted code rows of one card with both their line numbers. A context
 * row carries its new-side number in `data-line`, except in split view's left
 * column, where the two are swapped — that copy is marked so it is not counted twice.
 */
function rows(card: HTMLElement): Row[] {
  const sr = card.querySelector('diffs-container')?.shadowRoot
  if (!sr) return []
  return [...sr.querySelectorAll<HTMLElement>('[data-line][data-line-type]')].map((el) => {
    const n = Number(el.dataset.line)
    const alt = el.dataset.altLine ? Number(el.dataset.altLine) : null
    const type = el.dataset.lineType ?? ''
    if (type === 'change-deletion') return { el, add: null, del: n, copy: false }
    // rows opened from an unchanged run are `context-expanded`, numbered like context
    if (!type.startsWith('context')) return { el, add: n, del: null, copy: false }
    const left = !!el.closest('[data-deletions]')
    return { el, add: left ? alt : n, del: left ? n : alt, copy: left }
  })
}

const lineFor = (r: Row, side: Side) => (side === 'additions' ? r.add : r.del)
// a deleted row is the only one with no new-side number
const sameLine = (r: Row, h: Hit) => !r.copy && (h.side === 'additions' ? r.add === h.line : r.add === null && r.del === h.line)

/** Paint every match in the rows on screen, and the current one apart. */
export function paintHits(card: HTMLElement | null, term: string, matchCase: boolean, current: Hit | null) {
  const all: Range[] = []
  const now: Range[] = []
  if (card && term) {
    for (const r of rows(card)) {
      const found = rangesIn(r.el, term, !matchCase)
      all.push(...found)
      if (current && sameLine(r, current) && found[current.nth]) now.push(found[current.nth])
    }
  }
  return { all, now }
}

/**
 * Bring one hit's row on screen. A row the renderer has not painted does not
 * exist yet, so scroll towards it by the line distance from what is painted,
 * and look again once that lands.
 */
let seeking = 0
export function revealHit(card: HTMLElement, hit: Hit, scroller: HTMLElement, done: () => void) {
  // a newer jump supersedes this one: two loops would fight over the scroll position
  const id = ++seeking
  const seek = (depth: number): void => {
    if (id !== seeking) return
    const painted = rows(card).filter((r) => r.el.getBoundingClientRect().height > 0)
    const row = painted.find((r) => sameLine(r, hit))
    if (row) {
      const box = row.el.getBoundingClientRect()
      const view = scroller.getBoundingClientRect()
      // leave it alone when already readable: jumping on every keystroke is disorienting
      // vertical only: scrollIntoView would also slide the code sideways to the row's far edge
      if (box.top < view.top + 40 || box.bottom > view.bottom - 40) {
        scroller.scrollBy({ top: box.top - view.top - view.height / 2 })
        // look again: a card just switched to whole file is still laying out, and shifts the row after the scroll
        if (depth <= 12) return void setTimeout(() => seek(depth + 1), 60)
      }
      return done()
    }
    if (depth > 12) return done()
    const sided = painted.filter((r) => lineFor(r, hit.side) !== null)
    if (!sided.length) {
      card.scrollIntoView({ block: 'start' })
    } else {
      // by number, not DOM order: split view lists the whole left column first
      const n = (r: Row) => lineFor(r, hit.side)!
      const low = sided.reduce((a, b) => (n(b) < n(a) ? b : a))
      const high = sided.reduce((a, b) => (n(b) > n(a) ? b : a))
      const from = hit.line < n(low) ? low : high
      const height = low.el.getBoundingClientRect().height || 20
      const delta = (hit.line - n(from)) * height
      scroller.scrollBy({ top: from.el.getBoundingClientRect().top - scroller.getBoundingClientRect().top - scroller.clientHeight / 2 + delta })
    }
    // a timer, not animation frames: the renderer paints off its own scroll handling, and frames stall in a background tab
    setTimeout(() => seek(depth + 1), 60)
  }
  seek(0)
}
