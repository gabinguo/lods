import { useCallback, useRef, useState } from 'react'
import { errorText, lang, type Location } from './api'
import { lineNow } from './lineNow'

export interface RefTarget {
  /** what the user asked for: a symbol's code, or simply a file */
  mode: 'definition' | 'references' | 'file'
  symbol: string
  /** candidates; the panel shows `locations[index]` */
  locations: Location[]
  index: number
}

export interface Hover { text: string; docs: string; x: number; y: number }

export interface TokenAt {
  path: string
  line: number
  col: number
  symbol: string
  /** for a line of the diff, that line and its neighbours: the language server reads the working tree, where it may sit elsewhere */
  around?: string[]
  /** on a line this change removes, which the working tree no longer has */
  removed?: boolean
}

export interface MenuAt extends TokenAt {
  x: number
  y: number
  /** opened on a line of the diff, which can be commented on; the Reference panel's cannot */
  inDiff?: true
}

/** the compiler's own assertion says nothing to a reader: it was asked about a place it has no symbol for */
const lookupError = (e: unknown) => (/^Debug Failure/.test(errorText(e)) ? 'no lookup for this symbol' : errorText(e))

/** The same symbol where the working tree has it, or why it cannot be looked up there. */
async function inWorktree(at: TokenAt): Promise<TokenAt | string> {
  if (at.removed) return 'this line was removed: look the symbol up on the new side'
  if (!at.around) return at
  const file = await lang.file(at.path).catch(() => null)
  if (!file) return 'this file is no longer in the working tree: no lookup here'
  const line = lineNow(file.text.split('\n'), at.line, at.around)
  return line ? { ...at, line } : 'this line is not in the working tree any more: no lookup here'
}

/**
 * Editor-like symbol navigation, shared by the diff and the reference panel so
 * they use one history stack.
 */
export function useSymbols() {
  const [stack, setStack] = useState<RefTarget[]>([])
  const [hover, setHover] = useState<Hover | null>(null)
  const [menu, setMenu] = useState<MenuAt | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const hoverTimer = useRef<number>(0)

  const say = (msg: string) => {
    setNotice(msg)
    window.setTimeout(() => setNotice(null), 2500)
  }

  const push = useCallback((mode: RefTarget['mode'], symbol: string, locations: Location[]) => {
    setStack((s) => [...s, { mode, symbol, locations, index: 0 }])
  }, [])

  /** Show one file of the project that is not part of the change, from its top or at one line. */
  const openFile = useCallback((path: string, line = 0) => {
    setStack((s) => {
      const top = s.at(-1)
      const again = top?.mode === 'file' && top.locations[0].path === path
      if (again && top.locations[0].line === line) return s
      return [...(again ? s.slice(0, -1) : s), { mode: 'file', symbol: path, locations: [{ path, external: false, line, col: 0, preview: '' }], index: 0 }]
    })
  }, [])

  /** Look a symbol up and show the result, reporting anything that goes wrong. */
  const lookup = useCallback(
    async (mode: 'definition' | 'references', from: TokenAt) => {
      try {
        const at = await inWorktree(from)
        if (typeof at === 'string') return say(at)
        const locations = await lang[mode](at.path, at.line, at.col)
        if (!locations.length) return say(`no ${mode} for “${at.symbol}”`)
        push(mode, at.symbol, locations)
      } catch (e) {
        say(lookupError(e))
      }
    },
    [push],
  )

  /**
   * What VS Code does: go to the definition, unless you are already standing on
   * it, in which case the useful answer is who calls this. One gesture covers
   * both, so nothing has to be memorised.
   */
  const follow = useCallback(
    async (from: TokenAt) => {
      try {
        const at = await inWorktree(from)
        if (typeof at === 'string') return say(at)
        const defs = await lang.definition(at.path, at.line, at.col)
        const here = defs.length > 0 && defs.every((d) => d.path === at.path && d.line === at.line)
        if (!here && defs.length) return push('definition', at.symbol, defs)

        const refs = await lang.references(at.path, at.line, at.col)
        // Standing on a declaration nobody calls is worth saying out loud.
        const others = refs.filter((r) => !(r.path === at.path && r.line === at.line))
        if (!others.length) return say(here ? `“${at.symbol}” is never used elsewhere` : `no definition for “${at.symbol}”`)
        push('references', at.symbol, refs)
      } catch (e) {
        say(lookupError(e))
      }
    },
    [push],
  )

  const tokenClick = useCallback(
    (at: TokenAt, e: MouseEvent) => {
      if (e.metaKey || e.ctrlKey) {
        e.preventDefault()
        follow(at)
      } else if (e.altKey) {
        e.preventDefault()
        lookup('references', at)
      }
    },
    [follow, lookup],
  )

  // The timer can be cancelled, but a request already in flight cannot: without
  // this the answer for a token the pointer left seconds ago still pops a card,
  // over whatever the reviewer moved on to. Every hover gets a ticket; only the
  // newest one is allowed to show.
  const hoverTicket = useRef(0)

  const tokenEnter = useCallback((from: TokenAt, el: HTMLElement) => {
    window.clearTimeout(hoverTimer.current)
    const ticket = ++hoverTicket.current
    hoverTimer.current = window.setTimeout(async () => {
      const at = await inWorktree(from)
      if (typeof at === 'string' || ticket !== hoverTicket.current) return
      const info = await lang.hover(at.path, at.line, at.col).catch(() => null)
      if (!info || ticket !== hoverTicket.current) return
      const r = el.getBoundingClientRect()
      setHover({ ...info, x: r.left, y: r.bottom + 4 })
    }, 350)
  }, [])

  const tokenLeave = useCallback(() => {
    window.clearTimeout(hoverTimer.current)
    hoverTicket.current++
    setHover(null)
  }, [])

  const openMenu = useCallback((at: MenuAt) => {
    setHover(null)
    setMenu(at)
  }, [])
  const closeMenu = useCallback(() => setMenu(null), [])

  const current = stack.at(-1) ?? null
  const back = useCallback(() => setStack((s) => s.slice(0, -1)), [])
  const close = useCallback(() => setStack([]), [])
  const select = useCallback(
    (index: number) => setStack((s) => (s.length ? [...s.slice(0, -1), { ...s[s.length - 1], index }] : s)),
    [],
  )

  return {
    current, depth: stack.length, back, close, select,
    hover, notice, menu, openMenu, closeMenu,
    tokenClick, tokenEnter, tokenLeave, lookup, follow, say, openFile,
  }
}
