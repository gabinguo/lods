import { useCallback, useRef, useState } from 'react'
import { lang, type Location } from './api'

export interface RefTarget {
  /** what the user asked for */
  mode: 'definition' | 'references'
  symbol: string
  /** candidates; the panel shows `locations[index]` */
  locations: Location[]
  index: number
}

export interface Hover { text: string; docs: string; x: number; y: number }

/**
 * Editor-like symbol navigation: ⌘/Ctrl+click → definition, ⌥+click → references,
 * hover → type info. Kept outside components so the diff and the reference
 * panel share one history stack.
 */
export function useSymbols() {
  const [stack, setStack] = useState<RefTarget[]>([])
  const [hover, setHover] = useState<Hover | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const hoverTimer = useRef<number>(0)

  const say = (msg: string) => {
    setNotice(msg)
    window.setTimeout(() => setNotice(null), 2500)
  }

  const tokenClick = useCallback(async (path: string, line: number, col: number, symbol: string, e: MouseEvent) => {
    const mode = e.metaKey || e.ctrlKey ? 'definition' : e.altKey ? 'references' : null
    if (!mode) return
    e.preventDefault()
    try {
      const locations = await lang[mode](path, line, col)
      if (!locations.length) return say(`no ${mode} for “${symbol}”`)
      setStack((s) => [...s, { mode, symbol, locations, index: 0 }])
    } catch (err) {
      say(String(err).replace(/^Error: \d+ /, ''))
    }
  }, [])

  const tokenEnter = useCallback((path: string, line: number, col: number, el: HTMLElement) => {
    window.clearTimeout(hoverTimer.current)
    hoverTimer.current = window.setTimeout(async () => {
      const info = await lang.hover(path, line, col).catch(() => null)
      if (!info) return
      const r = el.getBoundingClientRect()
      setHover({ ...info, x: r.left, y: r.bottom + 4 })
    }, 350)
  }, [])

  const tokenLeave = useCallback(() => {
    window.clearTimeout(hoverTimer.current)
    setHover(null)
  }, [])

  const current = stack.at(-1) ?? null
  const back = useCallback(() => setStack((s) => s.slice(0, -1)), [])
  const close = useCallback(() => setStack([]), [])
  const select = useCallback((index: number) => setStack((s) => s.length ? [...s.slice(0, -1), { ...s[s.length - 1], index }] : s), [])

  return { current, depth: stack.length, back, close, select, hover, notice, tokenClick, tokenEnter, tokenLeave }
}
