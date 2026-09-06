/**
 * Jump between change blocks (Gerrit-style n/p). Blocks are runs of changed
 * rows inside each file card's shadow DOM. Cards far off-screen may not be
 * rendered yet by the virtualizer, so when no rendered block is found in the
 * wanted direction we fall to the next file card and retry after a frame.
 */
export function jumpHunk(scroller: HTMLElement, dir: 1 | -1, onFile?: (path: string) => void) {
  const cards = [...document.querySelectorAll<HTMLElement>('.file:not(.is-viewed)')]
  const top = scroller.getBoundingClientRect().top
  const blocks: { y: number; path: string; el: HTMLElement }[] = []
  for (const card of cards) {
    const sr = card.querySelector('diffs-container')?.shadowRoot
    if (!sr) continue
    const path = card.id.replace(/^file-/, '')
    let prev: HTMLElement | null = null
    for (const row of sr.querySelectorAll<HTMLElement>('[data-line-type^="change"]')) {
      // new block when this row is not adjacent to the previous changed row
      if (!prev || row.previousElementSibling !== prev) blocks.push({ y: row.getBoundingClientRect().top - top, path, el: row })
      prev = row
    }
  }
  // split view renders each line in two columns → same block twice at the same y
  blocks.sort((a, b) => a.y - b.y)
  const uniq = blocks.filter((b, i) => i === 0 || Math.abs(b.y - blocks[i - 1].y) > 2)
  const EPS = 4
  const target = dir === 1 ? uniq.find((b) => b.y > EPS) : [...uniq].reverse().find((b) => b.y < -EPS)
  if (target) {
    scroller.scrollBy({ top: target.y })
    onFile?.(target.path)
    flash(target.el)
    return
  }
  // nothing rendered in that direction: step to the next card and retry once it paints
  const next = dir === 1 ? cards.find((c) => c.getBoundingClientRect().top - top > EPS) : [...cards].reverse().find((c) => c.getBoundingClientRect().bottom - top < -EPS)
  if (!next) return
  next.scrollIntoView({ block: dir === 1 ? 'start' : 'end' })
  onFile?.(next.id.replace(/^file-/, ''))
  requestAnimationFrame(() => requestAnimationFrame(() => jumpHunk(scroller, dir, onFile)))
}

function flash(el: HTMLElement) {
  el.animate([{ outline: '2px solid var(--accent, #0969da)', outlineOffset: '-2px' }, { outline: '2px solid transparent' }], { duration: 900 })
}
