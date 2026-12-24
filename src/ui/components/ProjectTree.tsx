import { useEffect, useMemo, useState } from 'react'
import { FileIcon } from '../fileIcon'
import { score } from '../fuzzy'
import { Icon } from '../icons'
import { IconButton } from './ui'
import { buildTree, joinOnly, type Dir } from '../tree'

interface Props {
  /** every file of the project; null while it is being fetched */
  paths: string[] | null
  /** the ones under review: they open as a diff, and say so */
  changed: Set<string>
  /** the file on screen, wherever it is shown */
  current: string | null
  onOpen: (path: string) => void
}

/** more matches than anyone reads: past this, type another letter */
const MAX_HITS = 200

function build(paths: string[]): Dir {
  const sort = (d: Dir): Dir => {
    d.dirs.sort((a, b) => a.name.localeCompare(b.name)).forEach(sort)
    d.files.sort((a, b) => a.localeCompare(b))
    return d
  }
  return sort(buildTree(paths))
}

/** the whole project as folders, for the file a review needs but does not hold */
export function ProjectTree({ paths, changed, current, onOpen }: Props) {
  const [q, setQ] = useState('')
  const [open, setOpen] = useState<Set<string>>(new Set())
  const root = useMemo(() => build(paths ?? []), [paths])
  const term = q.trim()
  const hits = useMemo(() => {
    if (!term) return []
    return (paths ?? [])
      .map((path) => ({ path, s: score(`${path.slice(path.lastIndexOf('/') + 1)} ${path}`, term) }))
      .filter((h) => h.s >= 0)
      .sort((a, b) => a.s - b.s || a.path.localeCompare(b.path))
      .slice(0, MAX_HITS)
      .map((h) => h.path)
  }, [paths, term])

  // the file on screen is somewhere in here: open the folders down to it
  useEffect(() => {
    if (!current) return
    const parts = current.split('/').slice(0, -1)
    setOpen((prev) => new Set([...prev, ...parts.map((_, i) => parts.slice(0, i + 1).join('/'))]))
  }, [current])
  useEffect(() => {
    document.querySelector('.project-tree [aria-current="true"]')?.scrollIntoView({ block: 'nearest' })
  }, [current, open, paths])

  const file = (path: string, depth: number, withDir = false) => {
    const cut = path.lastIndexOf('/')
    return (
      <button
        key={path}
        type="button"
        className={`tree-row${path === current ? ' active' : ''}`}
        style={{ paddingLeft: 8 + depth * 14 }}
        aria-current={path === current ? 'true' : undefined}
        title={changed.has(path) ? `${path}: in this review` : path}
        onClick={() => onOpen(path)}
      >
        <FileIcon path={path} />
        <span className="tree-name">{path.slice(cut + 1)}</span>
        {withDir && <span className="tree-dir"><bdi>{cut > 0 ? path.slice(0, cut) : ''}</bdi></span>}
        {changed.has(path) && <span className="tree-changed">changed</span>}
      </button>
    )
  }
  const folder = (dir: Dir, depth: number): React.ReactNode => {
    const d = joinOnly(dir)
    const shown = open.has(d.path)
    return (
      <div key={dir.path}>
        <button
          type="button"
          className="tree-row is-dir"
          style={{ paddingLeft: 8 + depth * 14 }}
          aria-expanded={shown}
          title={d.path}
          onClick={() =>
            setOpen((prev) => {
              const next = new Set(prev)
              next.has(d.path) ? next.delete(d.path) : next.add(d.path)
              return next
            })
          }
        >
          <span className="tree-caret">{shown ? <Icon.caretDown size={11} aria-hidden="true" /> : <Icon.caretRight size={11} aria-hidden="true" />}</span>
          <span className="tree-name">{d.name}</span>
        </button>
        {shown && d.dirs.map((x) => folder(x, depth + 1))}
        {shown && d.files.map((f) => file(f, depth + 1))}
      </div>
    )
  }

  return (
    <>
      <label className="side-filter">
        <Icon.search size={14} aria-hidden="true" />
        <input
          autoFocus
          className="file-filter"
          aria-label="Find a project file"
          placeholder="Find a project file"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') (setQ(''), e.currentTarget.blur())
            if (e.key === 'Enter' && hits.length) onOpen(hits[0])
          }}
        />
        {!term && <IconButton icon={Icon.collapseAll} size={14} className="sm" label="Collapse folders" onClick={() => setOpen(new Set())} />}
      </label>
      <div className="side-body project-tree">
        {paths === null && <p className="side-quiet">Loading…</p>}
        {term ? (
          hits.length ? hits.map((h) => file(h, 0, true)) : paths && <p className="side-quiet">No file matches.</p>
        ) : (
          <>
            {root.dirs.map((d) => folder(d, 0))}
            {root.files.map((f) => file(f, 0))}
          </>
        )}
      </div>
    </>
  )
}
