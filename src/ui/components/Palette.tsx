import { useEffect, useMemo, useRef, useState } from 'react'
import { Overlay } from './Overlay'

export interface Command {
  id: string
  label: string
  hint?: string
  run: () => void
}

/** Subsequence match, the way an editor's quick-open behaves: "sbcm" finds
 *  "sidebar/Comment.tsx". Returns -1 when the letters are not all there, and
 *  otherwise how tight the run was, so exact prefixes sort first. */
function score(text: string, q: string): number {
  if (!q) return 0
  const lower = text.toLowerCase()
  let at = -1
  let gaps = 0
  for (const ch of q.toLowerCase()) {
    const next = lower.indexOf(ch, at + 1)
    if (next === -1) return -1
    if (at >= 0) gaps += next - at - 1
    at = next
  }
  // A hit late in a long path is worth less than the same hit in the basename.
  return gaps + lower.indexOf(q[0].toLowerCase()) * 0.1
}

interface Props {
  files: string[]
  commands: Command[]
  onFile: (path: string) => void
}

/**
 * Quick open and the command palette, the one control VS Code users reach for
 * before any menu: ⌘P for a file, ⌘⇧P (or a leading ">") for an action. It
 * takes its own hotkeys because useKeys deliberately ignores modified keys.
 */
export function Palette(p: Props) {
  const [open, setOpen] = useState(false)
  const [q, setQ] = useState('')
  const [sel, setSel] = useState(0)
  const input = useRef<HTMLInputElement>(null)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // F1 is the way in that no browser claims for itself: ⌘⇧P opens a private
      // window in Firefox and never reaches the page.
      const commands = e.key === 'F1'
      const quickOpen = (e.metaKey || e.ctrlKey) && !e.altKey && e.key.toLowerCase() === 'p'
      if (!commands && !quickOpen) return
      e.preventDefault()
      setQ(commands || e.shiftKey ? '>' : '')
      setSel(0)
      setOpen(true)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const cmdMode = q.startsWith('>')
  const term = cmdMode ? q.slice(1).trim() : q.trim()

  const rows = useMemo(() => {
    const items = cmdMode
      ? p.commands.map((c) => ({ key: c.id, label: c.label, hint: c.hint, run: c.run }))
      : p.files.map((f) => ({
          key: f,
          label: f.split('/').pop()!,
          hint: f.includes('/') ? f.slice(0, f.lastIndexOf('/')) : undefined,
          run: () => p.onFile(f),
        }))
    return items
      .map((it) => ({ it, s: score(`${it.label} ${it.hint ?? ''}`, term) }))
      .filter((r) => r.s >= 0)
      .sort((a, b) => a.s - b.s)
      .slice(0, 40)
      .map((r) => r.it)
  }, [cmdMode, term, p.commands, p.files, p.onFile])

  const pick = (i: number) => {
    const row = rows[i]
    if (!row) return
    setOpen(false)
    row.run()
  }

  return (
    <Overlay open={open} onClose={() => setOpen(false)} label="Quick open" className="palette">
      <div className="pal-panel" onClick={(e) => e.stopPropagation()}>
        <input
          ref={input}
          autoFocus
          value={q}
          placeholder="Go to file — type &gt; for commands"
          aria-label="Go to file, or > for commands"
          onChange={(e) => {
            setQ(e.target.value)
            setSel(0)
          }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') (e.preventDefault(), setSel((i) => Math.min(i + 1, rows.length - 1)))
            else if (e.key === 'ArrowUp') (e.preventDefault(), setSel((i) => Math.max(i - 1, 0)))
            else if (e.key === 'Enter') (e.preventDefault(), pick(sel))
          }}
        />
        <ul>
          {rows.map((r, i) => (
            <li
              key={r.key}
              className={i === sel ? 'active' : ''}
              onMouseEnter={() => setSel(i)}
              onClick={() => pick(i)}
            >
              <span className="name">{r.label}</span>
              {r.hint && <span className="dim mono">{r.hint}</span>}
            </li>
          ))}
          {rows.length === 0 && <li className="dim">No matching {cmdMode ? 'command' : 'file'}</li>}
        </ul>
      </div>
    </Overlay>
  )
}
