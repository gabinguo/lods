import { lineOffset } from './components/Ruler'
import { lineOf } from './diffDom'
import type { FileDiffMetadata } from '@pierre/diffs'
import { pageScroller } from './pageFocus'
import { moved, type Place } from './place'
import type { Change } from './rulerSpans'

export interface Cursor {
  path: string
  side: 'additions' | 'deletions'
  line: number
  /** set when lines were picked by hand: the other end of them, or this same line. c then means just these */
  from?: number
}

/** Where the landed block comes to rest, measured from the top of the viewport. */
const REST = 80
/** a row of code, as METRICS in FileCard has it */
const ROW = 20

export type Block = Pick<Cursor, 'side' | 'line'>

/** The page's scroller and its one file card, once both are on screen. */
export function pageOf(path: string) {
  const scroller = pageScroller()
  const card = document.getElementById(`file-${path}`)
  return scroller && card ? { scroller, card } : null
}

/** a card just put on the page is empty until its rows are drawn, and has nowhere to scroll */
const isDrawn = (card: HTMLElement) => (card.querySelector<HTMLElement>('diffs-container')?.offsetHeight ?? 0) > 1

/** the line a painted row shows */
const blockAt = (row: HTMLElement): Block => ({ side: row.closest('[data-deletions]') || row.dataset.lineType?.includes('deletion') ? 'deletions' : 'additions', line: lineOf(row) })

/** how far down the scrolled content a line sits, painted or not */
function topOf(scroller: HTMLElement, card: HTMLElement, b: Block) {
  const offset = lineOffset(card, b.line, b.side)
  return offset === undefined ? undefined : card.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop + offset
}

/** Bring one change to its resting place and park the cursor on it, once the file is drawn; see whenLaidOut. */
export function landOn(path: string, b: Block, whole = false) {
  putBack(path, { at: b, offset: REST, cursor: b }, undefined, whole)
}

// one jump at a time: a newer one, or the reader's own scroll, ends the one before
let moving = 0
/** the file a jump to a comment is still looking for its thread in */
let seeking: string | null = null
/**
 * The place last put on screen, until the reader moves: a page rebuilt twice in
 * a row goes back to the line it was asked for, not to where the first rebuild
 * could get. `rest` is where the scroller came to stand, unset until it has.
 */
let held: { path: string; place: Place; rest?: number } | null = null
let timer: number | undefined
const INPUTS = ['wheel', 'pointerdown', 'keydown']
const letGo = () => {
  held = null
  clearTimeout(timer)
  for (const e of INPUTS) window.removeEventListener(e, onInput, true)
}
const onInput = (e: Event) => {
  // typing a comment does not move the page
  const typing = e instanceof KeyboardEvent && (e.key.length === 1 || e.key === 'Backspace') && (e.target as Element).closest?.('input, textarea')
  if (!typing) letGo()
}
/** Another jump moves the page itself: stop holding it. */
export function takeOver() {
  letGo()
  seeking = null
  return ++moving
}

/**
 * Scroll a line to rest this far down the view, and keep it there while rows
 * drawn on the way settle their heights and push it off. The cursor's mark is
 * measured again with it.
 */
function hold(path: string, place: Place, b: Block, cursor: Block | null, landing: boolean) {
  letGo()
  const mine: NonNullable<typeof held> = { path, place }
  held = mine
  const look = (tries: number) => {
    const page = pageOf(path)
    const at = page && topOf(page.scroller, page.card, b)
    if (!page || at == null) return letGo()
    const mark = cursor && topOf(page.scroller, page.card, cursor)
    if (mark != null) page.scroller.dataset.hunkAt = String(mark)
    const top = Math.max(0, Math.min(at - place.offset, page.scroller.scrollHeight - page.scroller.clientHeight))
    if (Math.abs(page.scroller.scrollTop - top) > 1) page.scroller.scrollTo({ top })
    mine.rest = page.scroller.scrollTop
    // near the end of a file it lands further down than asked, and that is where it is then read
    if (landing) mine.place = { ...place, offset: at - mine.rest }
    if (tries < 10) timer = window.setTimeout(look, 32, tries + 1)
  }
  for (const e of INPUTS) window.addEventListener(e, onInput, { capture: true, passive: true })
  look(0)
}

/**
 * The next or previous change from where the reviewer is, Gerrit style; null
 * when this file has none further that way. The changes come from the diff's
 * own data and their places from the renderer's layout, never from the painted
 * rows: a long file paints only what is near the view, and looking for the next
 * change among those rows skipped the ones that were not painted yet.
 *
 * The cursor is an absolute offset in the scrolled content, not a viewport
 * position, so landing on a block never makes that same block look like the
 * next one.
 *
 * A change longer than the view is not passed over with most of it unread: going
 * down, the next stop is further on in that same change until its end is on screen.
 */
export function nextBlock(path: string, blocks: Change[], dir: 1 | -1): Block | null {
  const page = pageOf(path)
  if (!page) return null
  const { scroller, card } = page
  let at = Number(scroller.dataset.hunkAt ?? (dir === 1 ? -1 : Number.MAX_SAFE_INTEGER))
  // The cursor is where the reviewer last landed, until they scroll away from
  // it: then the next change is the one after what they are looking at, not
  // after a place they left screens ago.
  const view = { top: scroller.scrollTop, bottom: scroller.scrollTop + scroller.clientHeight }
  if (scroller.dataset.hunkAt === undefined ? view.top > 0 : isDrawn(card) && (at < view.top || at > view.bottom))
    at = dir === 1 ? view.top + REST - 2 : view.bottom
  const placed = blocks.map((b) => ({ b, at: topOf(scroller, card, b) })).filter((x): x is { b: Change; at: number } => x.at !== undefined)
  const on = dir === 1 && placed.filter((x) => x.at <= at + 1).at(-1)
  const more = on && lineBelow(on.b, view.bottom, (b) => topOf(scroller, card, b) ?? 0)
  if (more && more.at > at + 1) return more.b
  const found = dir === 1 ? placed.find((x) => x.at > at + 1) : placed.reverse().find((x) => x.at < at - 1)
  return found?.b ?? null
}

/** Where to go on reading a change that runs on past the bottom of the view; null when its end is on screen. */
function lineBelow(c: Change, bottom: number, top: (b: Block) => number) {
  // what was last on screen stays on it, at the place every landing rests
  const y = bottom - REST
  let next: { b: Block; at: number } | null = null
  let more = false
  for (const { side, from, to } of c.runs) {
    const end = top({ side, line: to })
    if (end < y) continue
    more ||= end + ROW > bottom + 1
    let lo = from
    let hi = to
    while (lo < hi) {
      const mid = (lo + hi) >> 1
      if (top({ side, line: mid }) < y) lo = mid + 1
      else hi = mid
    }
    const at = top({ side, line: lo })
    if (!next || at <= next.at) next = { b: { side, line: lo }, at }
  }
  return more ? next : null
}

/**
 * Run fn once the file is on the page and drawn; give up about a second after
 * that. Until its rows are drawn the page is empty and has nowhere to scroll.
 * `whole` waits for the file's unchanged lines too. A newer jump than `id` ends the wait.
 */
function whenLaidOut(id: number, path: string, probe: Block, fn: () => void, whole = false) {
  let tries = 0
  const look = () => {
    if (id !== moving) return
    const page = pageOf(path)
    const drawn = page && isDrawn(page.card) && (!whole || page.card.hasAttribute('data-whole'))
    if (drawn && lineOffset(page.card, probe.line, probe.side) !== undefined) return fn()
    // a timer, not frames: those stall in a tab the browser thinks is hidden
    if (tries++ < (drawn ? 60 : 600)) setTimeout(look, 16)
    // it is not coming: where the page is now is where the reader is
    else letGo()
  }
  look()
}

/** Where the reader is: the cursor's line while it is in view, else the line at the top; null at the top of the page. */
export function placeOf(path: string, cursor: Block | null, file?: FileDiffMetadata): Place | null {
  const page = pageOf(path)
  // one put there and not moved from since; a landing not settled yet is still on its way
  if (held?.path === path && (held.rest === undefined || !page || Math.abs(page.scroller.scrollTop - held.rest) < 2)) return { ...held.place, file: held.place.file ?? file }
  if (!page || seeking === path) return null
  const mark = cursor && topOf(page.scroller, page.card, cursor)
  const down = mark == null ? -1 : mark - page.scroller.scrollTop
  if (cursor && down >= 0 && down <= page.scroller.clientHeight - ROW) return { at: { side: cursor.side, line: cursor.line }, offset: down, cursor, file }
  if (page.scroller.scrollTop < 1) return null
  const view = page.scroller.getBoundingClientRect().top
  const rows = page.card.querySelector('diffs-container')?.shadowRoot?.querySelectorAll<HTMLElement>('[data-column-number]') ?? []
  const row = [...rows].find((r) => r.getBoundingClientRect().top >= view)
  if (!row) return null
  return { at: blockAt(row), offset: row.getBoundingClientRect().top - view, cursor, file }
}

/** The lines of code in view, top to bottom, whether the change touches them, and whether an edge of the view cuts them. */
export function linesInView(path: string): (Block & { changed: boolean; cut: boolean })[] {
  const page = pageOf(path)
  if (!page) return []
  const view = page.scroller.getBoundingClientRect()
  return [...(page.card.querySelector('diffs-container')?.shadowRoot?.querySelectorAll<HTMLElement>('[data-line]') ?? [])]
    .map((row) => ({ row, r: row.getBoundingClientRect() }))
    .filter(({ r }) => r.height > 0 && r.bottom > view.top && r.top < view.bottom)
    .sort((a, b) => a.r.top - b.r.top)
    .map(({ row, r }) => ({ ...blockAt(row), changed: !!row.dataset.lineType?.startsWith('change'), cut: r.top < view.top - 1 || r.bottom > view.bottom + 1 }))
}

/** Whether any of these lines is in view, or the page is still on its way to them. */
export function isInView(path: string, side: Block['side'], from: number, to: number): boolean {
  const page = pageOf(path)
  if (!page || (held?.path === path && held.rest === undefined) || !isDrawn(page.card)) return true
  const top = topOf(page.scroller, page.card, { side, line: from })
  const end = topOf(page.scroller, page.card, { side, line: to })
  if (top === undefined || end === undefined) return false
  return end + ROW > page.scroller.scrollTop && top < page.scroller.scrollTop + page.scroller.clientHeight
}

/** where a line is laid out, painted or not */
export const topIn = (path: string) => (b: Block) => {
  const card = pageOf(path)?.card
  return card && lineOffset(card, b.line, b.side)
}

/**
 * Take the cursor one line on. The page stays still while the cursor crosses
 * it and moves with it past the first or last third, so there is code to read ahead.
 */
export function followLine(path: string, was: Block, to: Block, d: 1 | -1) {
  const page = pageOf(path)
  if (!page) return
  const { scroller, card } = page
  const height = scroller.clientHeight
  const [from, now] = [was, to].map((b) => (topOf(scroller, card, b) ?? 0) - scroller.scrollTop)
  const ahead = d === 1 ? now > (height * 2) / 3 : now < height / 3
  putBack(path, { at: to, offset: Math.max(3 * ROW, Math.min(ahead ? from : now, height - 4 * ROW)), cursor: to })
}

/** Scroll that line back to where it was, once `file` (its version now) is drawn, and the cursor's own mark along with it. */
export function putBack(path: string, place: Place, file?: FileDiffMetadata, whole = false) {
  const id = takeOver()
  held = { path, place }
  const now = (b: Block) => (file ? moved(place.file, file, b) : b)
  const at = now(place.at)
  const cursor = place.cursor && now(place.cursor)
  whenLaidOut(id, path, at, () => hold(path, place, at, cursor, !file), whole)
}

/** Forget the cursor's mark: the page now shows different content. */
export function resetHunkCursor() {
  const scroller = pageScroller()
  if (scroller) delete scroller.dataset.hunkAt
}

let flashing: Animation | undefined
function flash(el: HTMLElement) {
  // two threads ringed at once would not say which one the keys act on
  flashing?.cancel()
  flashing = el.animate(
    [{ outline: '2px solid var(--accent, #0969da)', outlineOffset: '-2px' }, { outline: '2px solid transparent' }],
    { duration: 900 },
  )
}

/**
 * Bring one comment thread on screen. A card that has not been painted yet has
 * no thread to scroll to, so go to its line and look again once that renders.
 * `find` is asked each time: the comment moves when the rest of its file arrives.
 */
export function revealComment(cid: string, find: () => { filePath: string; lineNumber: number; side: 'additions' | 'deletions' } | undefined, onMiss: () => void) {
  // a newer jump supersedes this one: two of them would fight over the scroll position
  const id = takeOver()
  seeking = find()?.filePath ?? null
  const look = (tries: number) => {
    if (id !== moving) return
    const c = find()
    if (!c) return void (seeking = null)
    const page = pageOf(c.filePath)
    const el = document.getElementById(`comment-${cid}`)
    // A thread in rows the virtualizer has not painted is in the DOM but has
    // no box, and scrolling to it goes nowhere. Zero height means "not ready".
    const box = el?.getBoundingClientRect()
    if (page && el && box?.height) {
      const view = page.scroller.getBoundingClientRect()
      const off = box.top + box.height / 2 - (view.top + view.height / 2)
      const from = page.scroller.scrollTop
      if (Math.abs(off) > 2) page.scroller.scrollTop += off
      // rows near it settle their heights as they paint and push it away: look
      // again until it holds still, or the page has no further to scroll
      if (tries < 30 && Math.abs(page.scroller.scrollTop - from) > 2) return void setTimeout(() => look(tries + 1), 32)
      seeking = null
      return flash(el)
    }
    // Out of retries with nothing to show: the comment sits on a line this diff
    // does not contain, written against an older version of the file. Say so,
    // instead of leaving the reviewer pressing a key that appears to do nothing.
    // Given up on slowly: a file that is still unfolding or being rebuilt has the row a moment later,
    // and a dialog over it would claim otherwise.
    if (tries >= 45) {
      seeking = null
      return onMiss()
    }
    // the page may still be turning to this file, and its rows are virtualized:
    // a thread far down is only painted once its own line is on screen
    const at = page && c.lineNumber ? topOf(page.scroller, page.card, { side: c.side, line: c.lineNumber }) : undefined
    const top = page && at !== undefined ? Math.max(0, at - page.scroller.clientHeight / 2) : undefined
    // not again for the same place: every scroll makes the renderer start over
    if (page && top !== undefined && Math.abs(page.scroller.scrollTop - top) > 2) page.scroller.scrollTop = top
    // a timer, not frames: those stall in a tab the browser thinks is hidden
    setTimeout(() => look(tries + 1), 32)
  }
  look(0)
}
