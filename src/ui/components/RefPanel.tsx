import { useCallback, useEffect, useRef, useState } from 'react'
import { useStored } from '../useStored'
import { File } from '@pierre/diffs/react'
import { lang } from '../api'
import { rowSelector } from '../diffDom'
import { tokenAtPoint } from './tokenAtPoint'
import type { RefTarget } from '../useSymbols'
import { DIFF_CSS, THEME, type CodeTheme, type ThemeChoice } from './theme'

interface Props {
  target: RefTarget
  depth: number
  /** light / dark / follow the OS, chosen in the sidebar */
  themeType: ThemeChoice
  codeTheme: CodeTheme
  onBack: () => void
  onClose: () => void
  onSelect: (i: number) => void
  onTokenClick: (path: string, line: number, col: number, symbol: string, e: MouseEvent) => void
  onTokenEnter: (path: string, line: number, col: number, el: HTMLElement) => void
  onTokenLeave: () => void
  onTokenMenu: (at: { path: string; line: number; col: number; symbol: string; x: number; y: number }) => void
}

/**
 * Read-only view of code that is NOT part of the change under review.
 * Deliberately styled differently (teal stripe, "REFERENCE" label) so it can
 * never be mistaken for the MR diff.
 */
const MIN_WIDTH = 320

export function RefPanel({ target, depth, themeType, codeTheme, onBack, onClose, onSelect, onTokenClick, onTokenEnter, onTokenLeave, onTokenMenu }: Props) {
  const hovered = useRef<{ line: number; col: number; symbol: string } | null>(null)
  const fileBox = useRef<HTMLDivElement>(null)
  const loc = target.locations[target.index]
  const [text, setText] = useState<string | null>(null)
  const [err, setErr] = useState<string | null>(null)
  // The panel used to take a fixed 45%, squeezing the diff to a few characters.
  // kept with the other preferences rather than in localStorage alone, which starts empty on each new port
  const [savedWidth, saveWidth] = useStored<number | null>('refWidth', null)
  const [width, setWidth] = useState(() => (Number(savedWidth) >= MIN_WIDTH ? Number(savedWidth) : Math.round(window.innerWidth * 0.4)))
  const drag = useRef(false)

  const onDown = useCallback((e: React.PointerEvent) => {
    drag.current = true
    e.currentTarget.setPointerCapture(e.pointerId)
  }, [])
  const onMove = useCallback((e: React.PointerEvent) => {
    if (!drag.current) return
    const next = Math.max(MIN_WIDTH, Math.min(window.innerWidth - 360, window.innerWidth - e.clientX))
    setWidth(next)
  }, [])
  const onUp = useCallback(() => {
    if (!drag.current) return
    drag.current = false
    saveWidth(width)
  }, [width, saveWidth])

  useEffect(() => {
    setText(null)
    setErr(null)
    if (loc.external) return setErr('outside the repository (library / lib.d.ts)')
    lang.file(loc.path).then((f) => setText(f.text)).catch((e) => setErr(String(e)))
  }, [loc.path, loc.external])

  // Scroll the selected line into view once the file renders.
  useEffect(() => {
    if (text === null) return
    const t = window.setTimeout(() => {
      // Vertical-only: scrollIntoView also nudges the code horizontally and clips the left edge.
      const box = document.querySelector<HTMLElement>('.ref-panel .ref-file')
      const host = box?.querySelector('diffs-container')
      const row = host?.shadowRoot?.querySelector<HTMLElement>(rowSelector(loc.line))
      if (box && row) box.scrollTop += row.getBoundingClientRect().top - box.getBoundingClientRect().top - box.clientHeight / 2
    }, 50)
    return () => window.clearTimeout(t)
  }, [text, loc.line])

  return (
    <aside className="ref-panel" style={{ width }}>
      <div className="ref-grip" onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} title="Drag to resize" />
      <header>
        <span className="ref-badge">REFERENCE</span>
        <span className="dim">read-only · not part of this change</span>
        <span className="spacer" />
        {depth > 1 && <button onClick={onBack} title="Backspace">← back</button>}
        <button onClick={onClose} title="Esc">✕</button>
      </header>
      <div className="ref-title">
        <span className="dim">{target.mode} of</span> <code>{target.symbol}</code>
        <span className="dim"> · {target.locations.length} result{target.locations.length === 1 ? '' : 's'}</span>
      </div>
      {target.locations.length > 1 && (
        <ul className="ref-list">
          {target.locations.map((l, i) => (
            <li key={i} className={i === target.index ? 'active' : ''} onClick={() => onSelect(i)}>
              <div className="ref-loc mono dim">
                {l.path}:{l.line}
                {l.declaration && <span className="decl">declaration</span>}
              </div>
              <div className="ref-src mono">{l.preview}</div>
            </li>
          ))}
        </ul>
      )}
      <div
        className="ref-file"
        ref={fileBox}
        onContextMenu={(e) => {
          const at = tokenAtPoint(fileBox.current, e.clientX, e.clientY)
          if (!at) return
          e.preventDefault()
          onTokenMenu({ path: loc.path, line: at.line, col: at.col, symbol: at.symbol, x: e.clientX, y: e.clientY })
        }}
      >
        <div className="ref-path mono">{loc.path}:{loc.line}</div>
        {err && <div className="ref-err">{err}<pre>{loc.preview}</pre></div>}
        {text !== null && (
          <File
            file={{ name: loc.path, contents: text }}
            selectedLines={{ start: loc.line, end: loc.line }}
            options={{
              ...THEME,
              theme: codeTheme,
              // Without these the panel keeps the library defaults: it follows
              // the OS instead of the chosen theme, and misses the palette the
              // diff cards use.
              themeType,
              unsafeCSS: DIFF_CSS,
              disableFileHeader: true,
              onTokenClick: (p, e) => {
                const at = tokenAtPoint(fileBox.current, e.clientX, e.clientY)
                onTokenClick(loc.path, at?.line ?? p.lineNumber, at?.col ?? p.lineCharStart, at?.symbol ?? p.tokenText, e)
              },
              onTokenEnter: (p, e) => {
                const at = tokenAtPoint(fileBox.current, e.clientX, e.clientY)
                hovered.current = { line: at?.line ?? p.lineNumber, col: at?.col ?? p.lineCharStart, symbol: at?.symbol ?? p.tokenText }
                onTokenEnter(loc.path, hovered.current.line, hovered.current.col, p.tokenElement)
              },
              onTokenLeave: () => {
                hovered.current = null
                onTokenLeave()
              },
            }}
          />
        )}
      </div>
    </aside>
  )
}
