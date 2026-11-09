import { LINE_ROW, lineOf } from './diffDom'
import { lineOffset } from './components/Ruler'

export interface Cursor {
  path: string
  side: 'additions' | 'deletions'
  line: number
}

/** Where the landed block comes to rest, measured from the top of the viewport. */
const REST = 80

/**
 * Jump between change blocks, Gerrit style.
 *
 * Two things this has to get right. Files are walked in document order rather
 * than by scanning whatever the virtualizer has rendered, because far-away
 * cards get discarded and searching only rendered DOM skips whole files
 * silently. And the cursor is an absolute offset in the scrolled content, not a
 * viewport position, so landing on a block never makes that same block look
 * like the next one.
 */
export function jumpHunk(scroller: HTMLElement, dir: 1 | -1, onLand: (c: Cursor) => void, depth = 0) {
  const cards = [...document.querySelectorAll<HTMLElement>('.file:not(.is-collapsed):not(.is-folded)')]
  if (!cards.length || depth > cards.length + 2) return

  const top = scroller.getBoundingClientRect().top
  const abs = (el: Element) => el.getBoundingClientRect().top - top + scroller.scrollTop
  const at = Number(scroller.dataset.hunkAt ?? (dir === 1 ? -1 : Number.MAX_SAFE_INTEGER))

  const order = dir === 1 ? cards : [...cards].reverse()
  for (const card of order) {
    const rect = card.getBoundingClientRect()
    const cardTop = rect.top - top + scroller.scrollTop
    // Skip cards wholly behind the cursor; the card we are inside stays a candidate.
    if (dir === 1 ? cardTop + rect.height <= at : cardTop >= at) continue

    const blocks = blocksIn(card, abs)
    if (!blocks.length) {
      // Not painted yet. Bring it into view and retry once it renders.
      card.scrollIntoView({ block: dir === 1 ? 'start' : 'end' })
      requestAnimationFrame(() => requestAnimationFrame(() => jumpHunk(scroller, dir, onLand, depth + 1)))
      return
    }
    const target = dir === 1 ? blocks.find((b) => b.at > at + 1) : [...blocks].reverse().find((b) => b.at < at - 1)
    if (!target) continue // this file has changes, but none past the cursor

    scroller.dataset.hunkAt = String(target.at)
    scroller.scrollTo({ top: Math.max(0, target.at - REST) })
    flash(target.el)
    onLand({ path: card.id.replace(/^file-/, ''), side: target.side, line: target.line })
    return
  }
}

/** Forget the cursor — the review now shows different content. */
export function resetHunkCursor(scroller: HTMLElement | null) {
  if (scroller) delete scroller.dataset.hunkAt
}

interface Block { at: number; el: HTMLElement; side: 'additions' | 'deletions'; line: number }

/** The first row of each run of changed lines in one file card. */
function blocksIn(card: HTMLElement, abs: (el: Element) => number): Block[] {
  const sr = card.querySelector('diffs-container')?.shadowRoot
  if (!sr) return []
  const blocks: Block[] = []
  let prev: Element | null = null
  for (const row of sr.querySelectorAll<HTMLElement>('[data-line-type^="change"]')) {
    if (!prev || row.previousElementSibling !== prev) {
      blocks.push({
        at: abs(row),
        el: row,
        side: row.dataset.lineType?.includes('deletion') ? 'deletions' : 'additions',
        line: lineOf(row),
      })
    }
    prev = row
  }
  // Split view lays the same block out in two columns at the same height.
  blocks.sort((a, b) => a.at - b.at)
  return blocks.filter((b, i) => i === 0 || Math.abs(b.at - blocks[i - 1].at) > 2)
}

function flash(el: HTMLElement) {
  el.animate(
    [{ outline: '2px solid var(--accent, #0969da)', outlineOffset: '-2px' }, { outline: '2px solid transparent' }],
    { duration: 900 },
  )
}

/**
 * Bring one comment thread on screen. A card that has not been painted yet has
 * no thread to scroll to, so bring the file into view and retry once it renders.
 */
export function revealComment(
  c: { filePath: string; id: string; lineNumber: number; side: 'additions' | 'deletions' },
  onMiss?: () => void,
  depth = 0,
) {
  const el = document.getElementById(`comment-${c.id}`)
  // A thread in a card the virtualizer has not painted is in the DOM but has
  // no box, and scrolling to it goes nowhere. Zero height means "not ready".
  if (el && el.getBoundingClientRect().height > 0) {
    // Glide when the thread is close enough for the motion to say where you
    // went; teleport across a long review, where a slow scroll is just waiting.
    const near = Math.abs(el.getBoundingClientRect().top) < window.innerHeight * 2
    el.scrollIntoView({ block: 'center', behavior: near ? 'smooth' : 'auto' })
    flash(el)
    return
  }
  const card = document.getElementById(`file-${c.filePath}`)
  // Out of retries with nothing to show: the comment sits on a line this diff
  // does not contain — written against an older version of the file. Say so,
  // instead of leaving the reviewer pressing a key that appears to do nothing.
  if (!card || depth > 5) return onMiss?.()
  // rows inside a card are virtualized too: a thread far down a long file is
  // only painted once its own line is on screen, so go to the line, not the card
  const scroller = card.closest<HTMLElement>('.scroll')
  const offset = c.lineNumber ? lineOffset(card, c.lineNumber, c.side) : undefined
  if (scroller && offset !== undefined) {
    const top = card.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop + offset
    scroller.scrollTo({ top: Math.max(0, top - scroller.clientHeight / 2) })
  } else card.scrollIntoView({ block: 'start' })
  requestAnimationFrame(() => requestAnimationFrame(() => revealComment(c, onMiss, depth + 1)))
}
