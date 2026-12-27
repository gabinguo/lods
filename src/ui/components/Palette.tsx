import { useEffect, useMemo, useRef, useState, type ComponentType } from 'react'
import type { IconProps } from '@phosphor-icons/react'
import { Overlay } from './Overlay'
import { quickOpen, score, splitLine } from '../fuzzy'
import { FileIcon } from '../fileIcon'
import { Icon } from '../icons'

type Glyph = ComponentType<IconProps>

export interface Command {
  id: string
  label: string
  hint?: string
  /** for one whose picture is not always the same */
  icon?: Glyph
  run: () => void
}

interface Props {
  /** the files under review */
  files: string[]
  /** every file of the project; null until it has been asked for */
  project: string[] | null
  /** quick open was opened: the time to ask for them */
  onOpen: () => void
  commands: Command[]
  onFile: (path: string, line?: number) => void
}

/** one picture per command, the same one the action wears in the rail and the menus */
const COMMAND_ICON: Record<string, Glyph> = {
  finish: Icon.check,
  submit: Icon.submit,
  round: Icon.round,
  scope: Icon.scope,
  'scope-clear': Icon.scope,
  'viewed-all': Icon.viewed,
  'unview-all': Icon.reopen,
  'next-unviewed': Icon.arrowRight,
  'undo-viewed': Icon.reopen,
  back: Icon.arrowLeft,
  'copy-agent': Icon.copy,
  wrap: Icon.enter,
  theme: Icon.themeSystem,
  side: Icon.explorer,
  explorer: Icon.explorer,
  project: Icon.project,
  allcomments: Icon.comments,
  settings: Icon.settings,
  help: Icon.keyboard,
}

// the layout command is named for the layout it switches to, so it shows that one
const commandIcon = (c: Command): Glyph | undefined =>
  c.icon ?? (c.id === 'split' ? (c.label.toLowerCase().endsWith('unified') ? Icon.unified : Icon.split) : COMMAND_ICON[c.id])

/** what each command acts on; the order inside a group is the order it lists in before you type */
const GROUPS: [string, string[]][] = [
  ['Review', ['finish', 'submit', 'round', 'scope', 'scope-clear', 'viewed-all', 'unview-all', 'next-unviewed', 'undo-viewed', 'back', 'copy-agent', 'ask']],
  ['View', ['split', 'wrap', 'theme', 'side', 'explorer', 'project', 'allcomments']],
  ['App', ['settings', 'help']],
]

function placeOf(id: string): { group: string; order: number } {
  for (let g = 0; g < GROUPS.length; g++) {
    const i = GROUPS[g][1].indexOf(id)
    if (i >= 0) return { group: GROUPS[g][0], order: g * 100 + i }
  }
  // a command added without a place here still lists, after the known ones
  return { group: 'Other', order: GROUPS.length * 100 }
}

// "S" is the shifted key, and a lone capital beside lower-case caps reads as the same key
const capLabel = (k: string) => (/^[A-Z]$/.test(k) ? `⇧${k}` : k)

interface Row {
  key: string
  label: string
  /** the folder a file sits in */
  dir?: string
  /** the key hint for a command */
  keys?: string
  path?: string
  icon?: Glyph
  group: string
  run: () => void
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
  // set by the keyboard and by typing, so only they scroll the list; a row the
  // pointer moves onto is already where the reviewer is looking
  const reveal = useRef(false)
  const opened = useRef(p.onOpen)
  opened.current = p.onOpen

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
      opened.current()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const cmdMode = q.startsWith('>')
  const typed = cmdMode ? q.slice(1).trim() : q.trim()
  const { q: term, line } = cmdMode ? { q: typed, line: undefined } : splitLine(typed)

  const others = useMemo(() => {
    const review = new Set(p.files)
    return (p.project ?? []).filter((f) => !review.has(f))
  }, [p.project, p.files])

  const groups = useMemo(() => {
    const fileRow = (f: string, group: string): Row => ({
      key: f,
      label: f.split('/').pop()!,
      dir: f.includes('/') ? f.slice(0, f.lastIndexOf('/')) : undefined,
      path: f,
      group,
      run: () => p.onFile(f, line),
    })
    if (!cmdMode)
      return quickOpen(p.files, others, term)
        .filter((g) => g.paths.length > 0)
        .map((g) => ({ name: g.group, rows: g.paths.map((f) => fileRow(f, g.group)) }))
    const items: Row[] = p.commands
      .map((c, i) => ({ c, i, at: placeOf(c.id) }))
      .sort((a, b) => a.at.order - b.at.order || a.i - b.i)
      .map(({ c, at }) => ({ key: c.id, label: c.label, keys: c.hint, icon: commandIcon(c), group: at.group, run: c.run }))
    // the matcher reads the label, then the key
    const hits = items
      .map((it) => ({ it, s: score(`${it.label} ${it.keys ?? ''}`, term) }))
      .filter((r) => r.s >= 0)
      .sort((a, b) => a.s - b.s)
      .slice(0, 40)
    // groups follow their best match, so the row Enter runs is still the top one
    const out: { name: string; rows: Row[] }[] = []
    for (const { it } of hits) {
      let g = out.find((x) => x.name === it.group)
      if (!g) out.push((g = { name: it.group, rows: [] }))
      g.rows.push(it)
    }
    return out
  }, [cmdMode, term, line, p.commands, p.files, others, p.onFile])

  const rows = useMemo(() => groups.flatMap((g) => g.rows), [groups])

  useEffect(() => {
    if (!reveal.current) return
    reveal.current = false
    document.getElementById(`pal-row-${sel}`)?.scrollIntoView({ block: 'nearest' })
  }, [sel, groups])

  const pick = (i: number) => {
    const row = rows[i]
    if (!row) return
    setOpen(false)
    row.run()
  }

  let n = 0
  return (
    <Overlay open={open} onClose={() => setOpen(false)} label="Quick open" className="palette">
      <div className="pal-panel ov-card" onClick={(e) => e.stopPropagation()}>
        <div className="pal-input">
          {cmdMode ? <Icon.command size={17} aria-hidden="true" /> : <Icon.search size={17} aria-hidden="true" />}
          <input
            autoFocus
            role="combobox"
            aria-expanded
            aria-controls="pal-list"
            aria-autocomplete="list"
            aria-activedescendant={rows[sel] ? `pal-row-${sel}` : undefined}
            value={q}
            placeholder="Go to file"
            aria-label="Go to file, or > for commands"
            spellCheck={false}
            autoComplete="off"
            onChange={(e) => {
              reveal.current = true
              setQ(e.target.value)
              setSel(0)
            }}
            onKeyDown={(e) => {
              const down = e.key === 'ArrowDown'
              if (down || e.key === 'ArrowUp') {
                e.preventDefault()
                reveal.current = true
                setSel((i) => (down ? Math.min(i + 1, rows.length - 1) : Math.max(i - 1, 0)))
              } else if (e.key === 'Enter') (e.preventDefault(), pick(sel))
            }}
          />
          {!cmdMode && (
            <span className="pal-tip" aria-hidden="true">
              Type <kbd>&gt;</kbd> for commands
            </span>
          )}
        </div>
        <div id="pal-list" className="pal-list" role="listbox" aria-label={cmdMode ? 'Commands' : 'Project files'}>
          {groups.map((g) => (
            <div key={g.name} role="group" aria-label={g.name}>
              <div className="pal-label" aria-hidden="true">
                {g.name}
              </div>
              {g.rows.map((r) => {
                const i = n++
                const Glyph = r.icon
                return (
                  <div
                    key={r.key}
                    id={`pal-row-${i}`}
                    role="option"
                    aria-selected={i === sel}
                    className={`pal-row${i === sel ? ' active' : ''}`}
                    // move, not enter: a list scrolled by the keyboard, or opened
                    // under a resting pointer, must not hand the selection to it
                    onMouseMove={() => i !== sel && setSel(i)}
                    onClick={() => pick(i)}
                  >
                    {r.path ? (
                      <span className="pal-icon">
                        <FileIcon path={r.path} />
                      </span>
                    ) : Glyph ? (
                      <Glyph size={16} className="pal-icon" aria-hidden="true" />
                    ) : (
                      <span className="pal-icon" />
                    )}
                    <span className="pal-name">{r.label}</span>
                    {r.dir && <span className="pal-dir mono">{r.dir}</span>}
                    {r.keys && (
                      <span className="pal-keys">
                        {r.keys.split(' ').map((k) => (
                          <kbd key={k}>{capLabel(k)}</kbd>
                        ))}
                      </span>
                    )}
                  </div>
                )
              })}
            </div>
          ))}
          {rows.length === 0 && (
            <div className="pal-empty" role="presentation">
              No matching {cmdMode ? 'command' : 'file'}
            </div>
          )}
        </div>
        <div className="pal-foot" aria-hidden="true">
          <kbd>↑</kbd>
          <kbd>↓</kbd>
          <span>move</span>
          <kbd>↵</kbd>
          <span>{cmdMode ? 'run' : 'open'}</span>
          <kbd>Esc</kbd>
          <span>close</span>
        </div>
      </div>
    </Overlay>
  )
}
