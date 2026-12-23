import { useCallback, useEffect, useRef, useState, type PointerEvent } from 'react'
import { createPortal } from 'react-dom'
import type { FileDiffMetadata, SelectionSide } from '@pierre/diffs'
import { useVirtualizer } from '@pierre/diffs/react'
import type { Comment } from '../../types'
import type { Diagnostic } from '../api'
import { currentMatch, MATCH_EVENT } from '../selectionMatches'
import { changeSpans, matchSpans, type Kind, type Span } from '../rulerSpans'

/**
 * The overview ruler beside the review, like an editor's: one strip standing
 * for the file being read, with a mark wherever something is — changed lines,
 * matches of the selection, comments, type errors — and a box for what is on
 * screen. Click or drag to go there.
 */

/** type errors per file, published by each card so the ruler need not fetch them again */
const diagsByPath = new Map<string, Diagnostic[]>()
const DIAGS_EVENT = 'lods-diagnostics'
export function publishDiags(path: string, diags: Diagnostic[] | null) {
  if (diags) diagsByPath.set(path, diags)
  else diagsByPath.delete(path)
  // they come seconds after the diff, long after the marks were placed
  document.dispatchEvent(new Event(DIAGS_EVENT))
}

interface Mark { top: number; height: number; kind: Kind }
type LinePos = { top: number; height: number } | undefined
type Positioned = { getLinePosition(line: number, side?: SelectionSide): LinePos }

/** the renderer instance painting one file card, and its container */
function instanceIn(virtualizer: unknown, card: HTMLElement): [HTMLElement, Positioned] | undefined {
  // shortcut: reaches into the virtualizer's private map of rendered files; if a library update renames it, the ruler shows no marks and comment jumps fall back to the card top
  const observers = (virtualizer as { observers?: Map<HTMLElement, Positioned> } | null)?.observers
  return observers && [...observers].find(([el]) => card.contains(el))
}

// the mounted ruler's virtualizer, so code outside the scroller can ask where a line will be
let mounted: unknown = null

/** where a line sits, in px from the top of its file card, painted yet or not */
export function lineOffset(card: HTMLElement, line: number, side: SelectionSide): number | undefined {
  const entry = instanceIn(mounted, card)
  const pos = entry?.[1].getLinePosition(line, side)
  return pos && entry![0].getBoundingClientRect().top - card.getBoundingClientRect().top + pos.top
}

interface Props {
  files: FileDiffMetadata[]
  comments: Comment[]
}

export function Ruler({ files, comments }: Props) {
  const virtualizer = useVirtualizer()
  mounted = virtualizer
  const [path, setPath] = useState<string | null>(null)
  const [view, setView] = useState({ top: 0, height: 0, right: 0 })
  const [marks, setMarks] = useState<Mark[]>([])
  const [marksVersion, setMarksVersion] = useState(0)
  const strip = useRef<HTMLDivElement>(null)

  const scroller = () => document.querySelector<HTMLElement>('.main .scroll')
  const cardOf = (p: string) => document.getElementById(`file-${p}`)

  // the file being read is the one under the top of the viewport
  const track = useCallback(() => {
    const sc = scroller()
    if (!sc) return
    const box = sc.getBoundingClientRect()
    const probe = document.elementFromPoint(box.left + box.width / 2, box.top + 40)
    const card = probe?.closest<HTMLElement>('.file') ?? (path ? cardOf(path) : null)
    if (!card) return
    setPath(card.id.replace(/^file-/, ''))
    const r = card.getBoundingClientRect()
    const top = Math.max(0, (box.top - r.top) / r.height)
    const bottom = Math.min(1, (box.bottom - r.top) / r.height)
    setView({ top, height: Math.max(0, bottom - top), right: sc.offsetWidth - sc.clientWidth })
  }, [path])

  useEffect(() => {
    const sc = scroller()
    track()
    sc?.addEventListener('scroll', track, { passive: true })
    window.addEventListener('resize', track)
    // cards grow and shrink without a scroll: loading, folding, the renderer settling heights
    const grow = new ResizeObserver(track)
    if (sc?.firstElementChild) grow.observe(sc.firstElementChild)
    const settle = setTimeout(track, 500)
    const bump = () => setMarksVersion((v) => v + 1)
    document.addEventListener(MATCH_EVENT, bump)
    document.addEventListener(DIAGS_EVENT, bump)
    return () => {
      sc?.removeEventListener('scroll', track)
      window.removeEventListener('resize', track)
      grow.disconnect()
      clearTimeout(settle)
      document.removeEventListener(MATCH_EVENT, bump)
      document.removeEventListener(DIAGS_EVENT, bump)
    }
  }, [track, files])

  // marks come from the renderer's own layout, so lines it has not painted yet still land where they will be
  useEffect(() => {
    const file = path ? files.find((f) => f.name === path) : undefined
    const card = path ? cardOf(path) : null
    if (!file || !card || !virtualizer) return setMarks([])
    const measure = () => {
      const entry = instanceIn(virtualizer, card)
      if (!entry) return setMarks([])
      const [container, instance] = entry
      const cardBox = card.getBoundingClientRect()
      const offset = container.getBoundingClientRect().top - cardBox.top
      const spans: Span[] = [...changeSpans(file)]
      if (currentMatch?.path === path) spans.push(...matchSpans(file, currentMatch.text))
      for (const c of comments) {
        if (c.filePath === path && c.lineNumber) spans.push({ side: c.side, from: c.startLine ?? c.lineNumber, to: c.lineNumber, kind: 'comment' })
      }
      for (const d of diagsByPath.get(path!) ?? []) {
        spans.push({ side: 'additions', from: d.line, to: d.line, kind: d.severity === 'error' ? 'error' : 'warning' })
      }
      const out: Mark[] = []
      for (const s of spans) {
        const a = instance.getLinePosition(s.from, s.side)
        const b = s.to === s.from ? a : instance.getLinePosition(s.to, s.side)
        if (!a || !b) continue
        out.push({ top: (offset + a.top) / cardBox.height, height: (b.top + b.height - a.top) / cardBox.height, kind: s.kind })
      }
      setMarks(out)
    }
    measure()
    // the renderer settles real row heights a moment after painting; measure again once it has
    const t = setTimeout(measure, 400)
    return () => clearTimeout(t)
  }, [path, files, comments, virtualizer, marksVersion])

  const go = (e: PointerEvent<HTMLDivElement>) => {
    const sc = scroller()
    const card = path ? cardOf(path) : null
    const r = strip.current?.getBoundingClientRect()
    if (!sc || !card || !r) return
    const frac = Math.min(1, Math.max(0, (e.clientY - r.top) / r.height))
    const cardTop = card.getBoundingClientRect().top - sc.getBoundingClientRect().top + sc.scrollTop
    sc.scrollTo({ top: cardTop + frac * card.offsetHeight - sc.clientHeight / 2 })
  }

  // rendered inside the virtualizer for its context, but drawn beside the scroller rather than in it
  const main = document.querySelector('.main')
  if (!path || !main) return null
  return createPortal(
    <div
      ref={strip}
      className="ruler"
      style={{ right: view.right }}
      aria-hidden="true"
      title={`Overview of ${path}`}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId)
        go(e)
      }}
      onPointerMove={(e) => e.buttons === 1 && go(e)}
    >
      <div className="ruler-view" style={{ top: `${view.top * 100}%`, height: `${view.height * 100}%` }} />
      {marks.map((m, i) => (
        <div key={i} className={`ruler-mark ${m.kind}`} style={{ top: `${m.top * 100}%`, height: `max(2px, ${m.height * 100}%)` }} />
      ))}
    </div>,
    main,
  )
}
