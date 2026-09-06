import { useEffect, useState } from 'react'
import { File } from '@pierre/diffs/react'
import { lang } from '../api'
import type { RefTarget } from '../useSymbols'
import { THEME } from './theme'

interface Props {
  target: RefTarget
  depth: number
  onBack: () => void
  onClose: () => void
  onSelect: (i: number) => void
  onTokenClick: (path: string, line: number, col: number, symbol: string, e: MouseEvent) => void
  onTokenEnter: (path: string, line: number, col: number, el: HTMLElement) => void
  onTokenLeave: () => void
}

/**
 * Read-only view of code that is NOT part of the change under review.
 * Deliberately styled differently (purple stripe, "REFERENCE" label) so it can
 * never be mistaken for the MR diff.
 */
export function RefPanel({ target, depth, onBack, onClose, onSelect, onTokenClick, onTokenEnter, onTokenLeave }: Props) {
  const loc = target.locations[target.index]
  const [text, setText] = useState<string | null>(null)
  const [err, setErr] = useState<string | null>(null)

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
      const row = host?.shadowRoot?.querySelector<HTMLElement>(`[data-line="${loc.line}"], [data-line-number="${loc.line}"]`)
      if (box && row) box.scrollTop += row.getBoundingClientRect().top - box.getBoundingClientRect().top - box.clientHeight / 2
    }, 50)
    return () => window.clearTimeout(t)
  }, [text, loc.line])

  return (
    <aside className="ref-panel">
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
              <span className="mono dim">{l.path}:{l.line}</span> <span className="mono">{l.preview}</span>
            </li>
          ))}
        </ul>
      )}
      <div className="ref-file">
        <div className="ref-path mono">{loc.path}:{loc.line}</div>
        {err && <div className="ref-err">{err}<pre>{loc.preview}</pre></div>}
        {text !== null && (
          <File
            file={{ name: loc.path, contents: text }}
            selectedLines={{ start: loc.line, end: loc.line }}
            options={{
              ...THEME,
              disableFileHeader: true,
              onTokenClick: (p, e) => onTokenClick(loc.path, p.lineNumber, p.lineCharStart, p.tokenText, e),
              onTokenEnter: (p) => onTokenEnter(loc.path, p.lineNumber, p.lineCharStart, p.tokenElement),
              onTokenLeave,
            }}
          />
        )}
      </div>
    </aside>
  )
}
