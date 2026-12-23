/** what the browser scrolls with, when the focus is on something that scrolls */
const SCROLL_KEYS = new Set([' ', 'PageDown', 'PageUp', 'Home', 'End', 'ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight'])

/** what the page scrolls in; null while no file is on it */
export const pageScroller = () => document.querySelector<HTMLElement>('.main .scroll')

/** whether the focus is somewhere the reviewer types, or in a panel that owns the keyboard */
export const inUse = (el: Element | null) =>
  !!el?.closest('input, textarea, select, [contenteditable="true"], dialog[open], .dropdown, .ask-panel, .ref-panel')

/**
 * After a page turn the file takes the focus, so Space, PageDown and the arrows
 * scroll it. Left where it was, the focus is on the side bar row or the button
 * that turned the page: the keys then scroll the list, or Space presses the
 * button again and ticks a file nobody read.
 */
export function focusPage(name: string) {
  const scroller = pageScroller()
  if (!scroller) return
  // the renderer draws this element and takes no attributes for it. The label
  // is what a screen reader says when the page turns
  scroller.tabIndex = -1
  scroller.setAttribute('role', 'region')
  scroller.setAttribute('aria-label', name)
  if (!inUse(document.activeElement)) scroller.focus({ preventScroll: true })
}

/**
 * A comment box that closed leaves the focus nowhere: put it on the thread it
 * was in or became, once that is drawn, unless the reviewer has moved on.
 */
export function focusThread(id: string, tries = 20) {
  setTimeout(() => {
    const el = document.getElementById(`comment-${id}`)
    if (document.activeElement !== document.body) return
    if (el) el.focus({ preventScroll: true })
    else if (tries) focusThread(id, tries - 1)
  }, 32)
}

/** A control that closed or went away drops the focus on the body, where scroll keys do nothing. */
export function catchScrollKey(e: KeyboardEvent) {
  if (e.target === document.body && SCROLL_KEYS.has(e.key)) pageScroller()?.focus({ preventScroll: true })
}
