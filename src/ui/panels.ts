import { useCallback, useEffect, useRef, useState, type PointerEvent } from 'react'
import { useStored } from './useStored'

export type Panel = 'side' | 'ref' | 'ask'

/** the least each needs to be read; the side bar's is its one width, edge included */
const MIN = { side: 301, ref: 320, ask: 300 }
/** the least the page keeps: a line of code, the file's name and the button that moves on */
const PAGE = 480
/** under this the page is too narrow for two columns of code beside a panel */
const NARROW = 700

/**
 * The panels in the order they get room, the one just asked for first. Ask and
 * Reference give way to each other before the side bar does: a swap on the
 * right leaves the code where it is.
 */
export const bring = (order: Panel[], p: Panel): Panel[] =>
  p === 'side' ? ['side', ...order.filter((x) => x !== 'side')] : [p, 'side', p === 'ref' ? 'ask' : 'ref']

/** How wide each open panel is drawn, 0 for one there is no room for, and what the page is left with. */
export function fitPanels(room: number, open: Panel[], want: { ref: number; ask: number }) {
  const w = { side: 0, ref: 0, ask: 0 }
  let spare = room - PAGE
  open.forEach((p, i) => {
    // the first is what was asked for: it shows however small the window is
    if (i > 0 && spare < MIN[p]) return
    w[p] = MIN[p]
    spare -= MIN[p]
  })
  // what is over goes to the panels until each has the width it was dragged to
  const more = { ref: w.ref && Math.max(0, want.ref - MIN.ref), ask: w.ask && Math.max(0, want.ask - MIN.ask) }
  const share = Math.min(1, Math.max(0, spare) / (more.ref + more.ask || 1))
  w.ref += Math.floor(more.ref * share)
  w.ask += Math.floor(more.ask * share)
  return { ...w, page: room - w.side - w.ref - w.ask }
}

/** Which of the open panels are on screen, and how wide: the page always keeps room for its code. */
export function usePanels(open: Record<Panel, boolean>) {
  const [room, setRoom] = useState(window.innerWidth)
  useEffect(() => {
    const onResize = () => setRoom(window.innerWidth)
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])
  const [order, setOrder] = useState<Panel[]>(['side', 'ask', 'ref'])
  const show = useCallback((p: Panel) => setOrder((o) => bring(o, p)), [])

  // kept with the other preferences rather than in localStorage alone, which starts empty on each new port
  const [refWidth, saveRef] = useStored<number | null>('refWidth', null)
  const [askWidth, saveAsk] = useStored<number>('askWidth', 380)
  const [dragged, setDragged] = useState<{ ref: number; ask: number } | null>(null)
  const want = dragged ?? { ref: Number(refWidth) || Math.round(room * 0.4), ask: Number(askWidth) || 380 }
  const width = fitPanels(room, order.filter((p) => open[p]), want)

  const from = useRef<{ x: number; width: typeof width; to: typeof dragged } | null>(null)
  const grip = (p: 'ref' | 'ask') => ({
    title: 'Drag to resize',
    onPointerDown: (e: PointerEvent) => {
      from.current = { x: e.clientX, width, to: null }
      e.currentTarget.setPointerCapture(e.pointerId)
    },
    onPointerMove: (e: PointerEvent) => {
      if (!from.current) return
      const was = from.current.width
      const most = was[p] + Math.max(0, was.page - PAGE)
      // the other panel stays at the width it is drawn at, or it would fill the room this one gives up
      const to = { ref: was.ref || want.ref, ask: was.ask || want.ask, [p]: Math.max(MIN[p], Math.min(most, was[p] + from.current.x - e.clientX)) }
      from.current.to = to
      setDragged(to)
    },
    onLostPointerCapture: () => {
      const { width: was, to } = from.current ?? {}
      if (to && was?.ref) saveRef(to.ref)
      if (to && was?.ask) saveAsk(to.ask)
      from.current = null
      setDragged(null)
    },
  })

  const narrow = width.page < NARROW
  return { width, show, grip, narrow, oneColumn: width.ref > 0 || (width.ask > 0 && narrow) }
}

/** What a panel is handed to draw itself; hidden is still mounted, so it comes back as it was left. */
export interface PanelFrame {
  width: number
  hidden: boolean
  grip: ReturnType<ReturnType<typeof usePanels>['grip']>
}
