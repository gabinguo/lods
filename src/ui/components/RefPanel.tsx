import { useEffect, useMemo, useRef, useState } from 'react'
import { File } from '@pierre/diffs/react'
import { lang } from '../api'
import { rowSelector } from '../diffDom'
import { tokenAtPoint } from './tokenAtPoint'
import type { RefTarget } from '../useSymbols'
import type { SymbolHandlers } from './FileCard'
import type { PanelFrame } from '../panels'
import { around } from '../lineNow'
import { rowsPainted } from '../selectionMatches'
import { FIND_CURRENT, FIND_HIGHLIGHT, FindBar } from './FindBar'
import { DIFF_CSS, THEME, type CodeTheme, type ThemeChoice } from './theme'
import { IconButton } from './ui'
import { Icon } from '../icons'

interface Props extends PanelFrame, SymbolHandlers {
  target: RefTarget
  depth: number
  /** light / dark / follow the OS, chosen in the sidebar */
  themeType: ThemeChoice
  codeTheme: CodeTheme
  onBack: () => void
  onClose: () => void
  onSelect: (i: number) => void
  /** wrap long lines, as the diff does */
  wrapLines: boolean
  /** the files this review changes */
  changed: Set<string>
  /** those of them the page can show: the rest are outside the review scope */
  inScope: Set<string>
  /** go to a changed file's diff, at the line being read; `was` tells that line apart in another version */
  onDiff: (path: string, line: number, was: string[]) => void
  /** Cmd+F was pressed in here for this file */
  find: { path: string; seed: { text: string; nonce: number } } | null
  onFindClose: () => void
}

// one string for good: the renderer rebuilds the file for a fresh one
const REF_CSS = `
  ${DIFF_CSS}
  ::highlight(${FIND_HIGHLIGHT}) { background-color: #ea5c0055; }
  ::highlight(${FIND_CURRENT}) { background-color: light-dark(#f8c400cc, #f8c40099); color: light-dark(#000, #fff); }
`

/** past this a file is a bundle or data, and drawing all of it would stall the page */
const MAX_TEXT = 1_500_000

/**
 * Read-only view of the working tree beside the change under review.
 * Deliberately styled differently (teal stripe, "REFERENCE" label) so it can
 * never be mistaken for the MR diff.
 */
export function RefPanel({ width, hidden, grip, target, depth, themeType, codeTheme, wrapLines, changed, inScope, find, onBack, onClose, onSelect, onDiff, onFindClose, onTokenClick, onTokenEnter, onTokenLeave, onTokenMenu }: Props) {
  const fileBox = useRef<HTMLDivElement>(null)
  const loc = target.locations[target.index]
  const [text, setText] = useState<string | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const plain = useMemo(() => (text === null ? null : { name: loc.path, text }), [loc.path, text])

  useEffect(() => {
    setText(null)
    setErr(null)
    if (loc.external) return setErr('outside the repository (library / lib.d.ts)')
    lang.file(loc.path).then(
      (f) => (f.text.length > MAX_TEXT ? setErr('This file is too large to show here.') : setText(f.text)),
      () => setErr('This file cannot be shown: it is binary, or no longer there.'),
    )
  }, [loc.path, loc.external])

  // Scroll the selected line into view once the file renders.
  useEffect(() => {
    // a file opened for itself is read from its top
    if (text === null) return
    if (!loc.line) return void fileBox.current?.scrollTo(0, 0)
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
    <aside className="ref-panel" hidden={hidden} style={{ width }}>
      <div className="ref-grip" {...grip} />
      <header className="ref-head">
        <span className="ref-badge">REFERENCE</span>
        <span className="ref-note">read-only · {changed.has(loc.path) ? 'changed in this review' : 'not part of this change'}</span>
        {inScope.has(loc.path) && (
          <IconButton icon={Icon.diff} label="Open in the diff" onClick={() => onDiff(loc.path, loc.line, around(text?.split('\n') ?? [], loc.line))} />
        )}
        {depth > 1 && <IconButton icon={Icon.arrowLeft} label="Back (Backspace)" onClick={onBack} />}
        <IconButton icon={Icon.close} label="Close the Reference panel (Esc)" onClick={onClose} />
      </header>
      {target.mode !== 'file' && (
        <div className="ref-title">
          <span className="dim">{target.mode} of</span> <code>{target.symbol}</code>
          <span className="dim"> · {target.locations.length} result{target.locations.length === 1 ? '' : 's'}</span>
        </div>
      )}
      {target.locations.length > 1 && (
        <ul className="ref-list">
          {target.locations.map((l, i) => (
            <li key={i}>
              <button type="button" className={`ref-item${i === target.index ? ' active' : ''}`} aria-current={i === target.index ? 'true' : undefined} onClick={() => onSelect(i)}>
                <span className="ref-loc mono">
                  <span className="ref-loc-path">
                    {l.path}:{l.line}
                  </span>
                  {l.declaration && <span className="decl">declaration</span>}
                  {changed.has(l.path) && <span className="in-review">changed</span>}
                </span>
                <span className="ref-src mono">{l.preview}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {plain && find?.path === loc.path && <FindBar key={loc.path} file={plain} seed={find.seed} onClose={onFindClose} />}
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
        <div className="ref-path mono">{loc.path}{loc.line > 0 && `:${loc.line}`}</div>
        {err && <div className="ref-err">{err}<pre>{loc.preview}</pre></div>}
        {text !== null && (
          <File
            file={{ name: loc.path, contents: text }}
            selectedLines={loc.line > 0 ? { start: loc.line, end: loc.line } : null}
            options={{
              ...THEME,
              theme: codeTheme,
              // Without these the panel keeps the library defaults: it follows
              // the OS instead of the chosen theme, and misses the palette the
              // diff cards use.
              themeType,
              unsafeCSS: REF_CSS,
              overflow: wrapLines ? 'wrap' : 'scroll',
              disableFileHeader: true,
              onTokenClick: (p, e) => {
                const at = tokenAtPoint(fileBox.current, e.clientX, e.clientY)
                onTokenClick({ path: loc.path, line: at?.line ?? p.lineNumber, col: at?.col ?? p.lineCharStart, symbol: at?.symbol ?? p.tokenText }, e)
              },
              onTokenEnter: (p, e) => {
                const at = tokenAtPoint(fileBox.current, e.clientX, e.clientY)
                onTokenEnter({ path: loc.path, line: at?.line ?? p.lineNumber, col: at?.col ?? p.lineCharStart, symbol: at?.symbol ?? p.tokenText }, p.tokenElement)
              },
              onTokenLeave,
              // colours arrive as new rows, and the find marks were on the old ones
              onPostRender: rowsPainted,
            }}
          />
        )}
      </div>
    </aside>
  )
}
