import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { FileDiffMetadata } from '@pierre/diffs'
import { PAINTED_EVENT } from '../selectionMatches'
import { takeOver } from '../hunkNav'
import { pageScroller } from '../pageFocus'
import { paintHits, revealHit, searchFile, searchText } from '../find'
import { Icon } from '../icons'
import { IconButton } from './ui'

export const FIND_HIGHLIGHT = 'lods-find'
export const FIND_CURRENT = 'lods-find-current'
/** the padding .main:has(> .find) gives the page */
const ROOM = 48

// not in this TypeScript's DOM lib yet
declare const Highlight: new (...ranges: Range[]) => object
const highlights = () => (CSS as unknown as { highlights?: Map<string, object> }).highlights

interface Props {
  /** a file of the review, or the whole text of the one in the Reference panel */
  file: FileDiffMetadata | { name: string; text: string }
  /** what was selected when Cmd+F was pressed; a new nonce re-seeds the box */
  seed: { text: string; nonce: number }
  /** unfold the card, so the match has a row to land on; `whole` shows the unchanged runs too */
  onOpen?: (path: string, whole?: boolean) => void
  /** `folded`: the match last gone to is in an unchanged run, which needs every line shown */
  onClose: (folded: boolean) => void
}

/** VS Code's find widget, for the one file it was opened on. */
export function FindBar({ file, seed, onOpen, onClose }: Props) {
  const close = () => onClose(!!current?.gap)
  const [term, setTerm] = useState(seed.text)
  const [matchCase, setMatchCase] = useState(false)
  const [index, setIndex] = useState(0)
  const input = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (seed.text) setTerm(seed.text)
    input.current?.focus()
    input.current?.select()
  }, [seed.nonce, seed.text])

  const hits = useMemo(() => ('text' in file ? searchText(file.text, term, matchCase) : searchFile(file, term, matchCase)), [file, term, matchCase])
  // typing narrows the list; keep the cursor in range rather than restarting at the top
  const at = hits.length ? Math.min(index, hits.length - 1) : -1
  const current = at >= 0 ? hits[at] : null

  // the panel's file is its own scroller
  const panel = () => document.querySelector<HTMLElement>('.ref-panel .ref-file')
  const card = () => ('text' in file ? panel() : document.getElementById(`file-${file.name}`))
  const scroller = () => ('text' in file ? panel() : pageScroller())

  // the stylesheet opens this much room over the first line while the bar is up; at the
  // top of the file that shows, anywhere else the code being read stays where it is
  useLayoutEffect(() => {
    // in the Reference panel it has a row of its own
    if ('text' in file) return
    const s = scroller()
    if (s?.scrollTop) s.scrollTop += ROOM
    return () => void (s && (s.scrollTop -= ROOM))
  }, [])

  // paint on every change and whenever the renderer paints new rows under a scroll
  const paintNow = useRef<() => Range | undefined>(() => undefined)
  useEffect(() => {
    const hl = highlights()
    if (!hl) return
    const paint = () => {
      const { all, now } = paintHits(card(), term, matchCase, current)
      hl.set(FIND_HIGHLIGHT, new Highlight(...all))
      hl.set(FIND_CURRENT, new Highlight(...now))
      return now[0]
    }
    paintNow.current = paint
    paint()
    let frame = 0
    let timer = 0
    const onScroll = () => {
      cancelAnimationFrame(frame)
      clearTimeout(timer)
      frame = requestAnimationFrame(paint)
      // the renderer fills in rows a beat after the scroll that exposed them
      timer = window.setTimeout(paint, 150)
    }
    const el = scroller()
    el?.addEventListener('scroll', onScroll, { passive: true })
    document.addEventListener(PAINTED_EVENT, onScroll)
    return () => {
      cancelAnimationFrame(frame)
      clearTimeout(timer)
      el?.removeEventListener('scroll', onScroll)
      document.removeEventListener(PAINTED_EVENT, onScroll)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [file.name, term, matchCase, current?.side, current?.line, current?.nth])

  useEffect(() => () => {
    highlights()?.delete(FIND_HIGHLIGHT)
    highlights()?.delete(FIND_CURRENT)
  }, [])

  // follow the current match, like an editor does while you type
  useEffect(() => {
    const c = card()
    const s = scroller()
    if (!current || !c || !s) return
    if (c.matches('.is-folded, .is-collapsed') || (current.gap && !c.hasAttribute('data-whole'))) onOpen?.(file.name, current.gap)
    // a beat for an unfolded card to lay out its rows first
    const t = setTimeout(() => {
      // showing every line put the page back where it was: the match is the place to be now
      if (!('text' in file)) takeOver()
      revealHit(card() ?? c, current, s, () => {
        // a long line scrolls sideways inside its column: bring the word itself into view
        const r = paintNow.current()
        const code = r?.startContainer.parentElement?.closest<HTMLElement>('[data-code]')
        if (!r || !code) return
        const box = r.getBoundingClientRect()
        const view = code.getBoundingClientRect()
        if (box.left < view.left || box.right > view.right) code.scrollLeft += box.left - view.left - view.width / 3
      })
    }, 30)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [file.name, current?.side, current?.line, current?.nth])

  const step = (d: 1 | -1) => hits.length && setIndex((at + d + hits.length) % hits.length)

  return (
    <div className="find" role="search" aria-label={`Find in ${file.name}`}>
      <span className="find-field">
        <Icon.search size={14} aria-hidden="true" />
        <input
          ref={input}
          value={term}
          placeholder="Find"
          aria-label="Find in file"
          spellCheck={false}
          onChange={(e) => setTerm(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') { e.preventDefault(); step(e.shiftKey ? -1 : 1) }
            else if (e.key === 'Escape') { e.preventDefault(); close() }
            else if (e.key === 'c' && e.altKey) { e.preventDefault(); setMatchCase((m) => !m) }
          }}
        />
        <button
          type="button"
          className={`find-opt${matchCase ? ' on' : ''}`}
          aria-pressed={matchCase}
          aria-label="Match case"
          title="Match case  (alt+c)"
          onClick={() => setMatchCase((m) => !m)}
        >Aa</button>
      </span>
      <span className="find-count" aria-live="polite">
        {!term ? '' : hits.length ? `${at + 1} of ${hits.length}` : 'No results'}
      </span>
      <IconButton icon={Icon.arrowUp} label="Previous match  (shift+enter)" disabled={!hits.length} onClick={() => step(-1)} />
      <IconButton icon={Icon.arrowDown} label="Next match  (enter)" disabled={!hits.length} onClick={() => step(1)} />
      <IconButton icon={Icon.close} label="Close find  (escape)" onClick={close} />
    </div>
  )
}
