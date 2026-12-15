import { useMemo, useState } from 'react'
import { Overlay } from './Overlay'
import { IconButton } from './ui'
import { FileIcon } from '../fileIcon'
import { Icon } from '../icons'
import { EMPTY_SCOPE, TEST_GLOBS, globRe, ruled, scoper, toggle, type Scope } from '../scope'

interface Dir {
  path: string
  dirs: Map<string, Dir>
  files: string[]
}

function tree(paths: string[]): Dir {
  const root: Dir = { path: '', dirs: new Map(), files: [] }
  for (const p of paths) {
    let d = root
    for (const part of p.split('/').slice(0, -1)) {
      if (!d.dirs.has(part)) d.dirs.set(part, { path: d.path ? `${d.path}/${part}` : part, dirs: new Map(), files: [] })
      d = d.dirs.get(part)!
    }
    d.files.push(p)
  }
  return root
}

const allUnder = (d: Dir): string[] => [...d.files, ...[...d.dirs.values()].flatMap(allUnder)]

/** Checkbox with a third, mixed state, which the attribute alone cannot set. */
function Check({ state, onChange, label }: { state: 'on' | 'off' | 'some'; onChange: (on: boolean) => void; label: string }) {
  return (
    <input
      type="checkbox"
      aria-label={label}
      checked={state === 'on'}
      ref={(el) => {
        if (el) el.indeterminate = state === 'some'
      }}
      onChange={() => onChange(state !== 'on')}
    />
  )
}

interface RowProps {
  dir: Dir
  rules: string[]
  hidden: (path: string) => boolean
  shut: Set<string>
  onShut: (path: string) => void
  onSet: (path: string, on: boolean) => void
}

function Folder({ dir, rules, hidden, shut, onShut, onSet }: RowProps) {
  // Compact folders, the way the editor's explorer does: a chain of folders
  // holding nothing but the next one is one row.
  let d = dir
  let name = dir.path.split('/').pop()!
  while (d.files.length === 0 && d.dirs.size === 1) {
    d = [...d.dirs.values()][0]
    name += `/${d.path.split('/').pop()}`
  }
  const files = allUnder(d)
  const on = files.filter((f) => ruled(rules, f)).length
  const open = !shut.has(d.path)
  return (
    <li>
      <div className="scope-row">
        <button className="scope-twisty" onClick={() => onShut(d.path)} aria-expanded={open} aria-label={`${open ? 'Collapse' : 'Expand'} ${name}`}>
          {open ? <Icon.caretDown size={12} aria-hidden="true" /> : <Icon.caretRight size={12} aria-hidden="true" />}
        </button>
        <label>
          <Check state={on === files.length ? 'on' : on === 0 ? 'off' : 'some'} onChange={(v) => onSet(d.path, v)} label={d.path} />
          <span className="mono">{name}</span>
          <span className="scope-count mono">{on === files.length ? files.length : `${on}/${files.length}`}</span>
        </label>
      </div>
      {open && <Children dir={d} rules={rules} hidden={hidden} shut={shut} onShut={onShut} onSet={onSet} />}
    </li>
  )
}

function Children(p: RowProps) {
  const dirs = [...p.dir.dirs.values()].sort((a, b) => a.path.localeCompare(b.path))
  return (
    <ul>
      {dirs.map((d) => (
        <Folder key={d.path} {...p} dir={d} />
      ))}
      {p.dir.files.map((f) => (
        <li key={f}>
          <label className={`scope-row scope-file ${p.hidden(f) ? 'hidden-by-pattern' : ''}`} title={p.hidden(f) ? 'Hidden by a pattern below' : f}>
            <Check state={ruled(p.rules, f) ? 'on' : 'off'} onChange={(v) => p.onSet(f, v)} label={f} />
            <FileIcon path={f} />
            <span className="mono">{f.split('/').pop()}</span>
          </label>
        </li>
      ))}
    </ul>
  )
}

function Body({ paths, scope, onScope, onClose }: { paths: string[]; scope: Scope; onScope: (s: Scope) => void; onClose: () => void }) {
  const root = useMemo(() => tree(paths), [paths])
  const [shut, setShut] = useState<Set<string>>(new Set())
  // The text is kept as typed: re-deriving it from the parsed list would eat
  // the comma before the reviewer gets to type the next pattern.
  const [draft, setDraft] = useState(scope.hide.join(', '))
  const inScope = useMemo(() => scoper(scope), [scope])
  const hidden = useMemo(() => {
    const res = scope.hide.map(globRe)
    return (path: string) => res.some((re) => re.test(path))
  }, [scope.hide])
  const count = paths.filter(inScope).length
  const ruledIn = paths.filter((f) => ruled(scope.rules, f)).length
  const all = ruledIn === paths.length ? 'on' : ruledIn === 0 ? 'off' : 'some'

  const setHide = (hide: string[]) => {
    onScope({ ...scope, hide })
    setDraft(hide.join(', '))
  }
  const testsHidden = TEST_GLOBS.every((g) => scope.hide.includes(g))

  return (
    // the card takes the focus on open, as the shortcuts card does; Tab goes on to the close button and the tree
    <div className="scope-panel ov-card" tabIndex={-1}>
      <div className="ov-head">
        <h2 className="ov-title">Review scope</h2>
        <span className="ov-sub">
          {count} of {paths.length} files in the review
        </span>
        <IconButton icon={Icon.close} label="Close (Esc)" onClick={onClose} />
      </div>
      <div className="scope-body">
        <p className="set-note">Check the folders you are reviewing now. The rest leave the diff, the explorer and the viewed count until you check them back.</p>
        <div className="scope-tree">
          <label className="scope-row scope-all">
            <Check state={all} onChange={(v) => onScope({ ...scope, rules: toggle(scope.rules, '', v) })} label="Every file" />
            <span>Every file</span>
          </label>
          <Children
            dir={root}
            rules={scope.rules}
            hidden={hidden}
            shut={shut}
            onShut={(path) =>
              setShut((prev) => {
                const next = new Set(prev)
                next.has(path) ? next.delete(path) : next.add(path)
                return next
              })
            }
            onSet={(path, on) => onScope({ ...scope, rules: toggle(scope.rules, path, on) })}
          />
        </div>
        <div className="scope-hide">
          <label htmlFor="scope-hide">Also hide paths matching</label>
          <div className="scope-hide-row">
            <input
              id="scope-hide"
              className="scope-input mono"
              placeholder="*.test.*, __tests__, docs/**"
              spellCheck={false}
              value={draft}
              onChange={(e) => {
                setDraft(e.target.value)
                onScope({ ...scope, hide: e.target.value.split(/[,\s]+/).filter(Boolean) })
              }}
            />
            <button
              className={testsHidden ? 'on' : ''}
              aria-pressed={testsHidden}
              onClick={() => setHide(testsHidden ? scope.hide.filter((g) => !TEST_GLOBS.includes(g)) : [...new Set([...scope.hide, ...TEST_GLOBS])])}
              title={TEST_GLOBS.join('  ')}
            >
              {testsHidden ? 'Show tests' : 'Hide tests'}
            </button>
          </div>
        </div>
      </div>
      <div className="ov-foot">
        <button onClick={() => (onScope(EMPTY_SCOPE), setDraft(''))}>Review everything</button>
        <button className="primary" onClick={onClose}>
          Done
        </button>
      </div>
    </div>
  )
}

/** Pick the part of the review to read now: a modal of every folder in it, checked in or out at once. */
export function ScopePanel({ open, onClose, ...rest }: { open: boolean; onClose: () => void; paths: string[]; scope: Scope; onScope: (s: Scope) => void }) {
  return (
    <Overlay open={open} onClose={onClose} label="Review scope" className="scope">
      <Body {...rest} onClose={onClose} />
    </Overlay>
  )
}
