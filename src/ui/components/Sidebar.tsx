import { useMemo, useState } from 'react'
import type { FileDiffMetadata } from '@pierre/diffs'
import type { Comment, Meta } from '../../types'
import { ago, type DiffStyle } from '../App'

interface Props {
  meta: Meta
  commit: string
  onCommit: (sha: string) => void
  files: FileDiffMetadata[]
  totalFiles: number
  active: string | null
  viewed: Set<string>
  comments: Comment[]
  draftsTotal: number
  draftsHere: number
  onFile: (path: string) => void
  diffStyle: DiffStyle
  onDiffStyle: (s: DiffStyle) => void
  onExport: () => void
  onMarkReviewed: () => void
  onSubmitReview: () => void
  onBase: (base: string | null) => void
  filter: string
  onFilter: (f: string) => void
}

interface Node {
  dir: string
  files: FileDiffMetadata[]
}

/** Group files by directory so long shared prefixes are written once. */
function group(files: FileDiffMetadata[]): Node[] {
  const map = new Map<string, FileDiffMetadata[]>()
  for (const f of files) {
    const i = f.name.lastIndexOf('/')
    const dir = i === -1 ? '' : f.name.slice(0, i)
    map.set(dir, [...(map.get(dir) ?? []), f])
  }
  return [...map.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([dir, files]) => ({ dir, files }))
}

const counts = (f: FileDiffMetadata) =>
  f.hunks.reduce((a, h) => ({ add: a.add + h.additionCount, del: a.del + h.deletionCount }), { add: 0, del: 0 })

export function Sidebar(p: Props) {
  const { meta, commit, files, viewed, comments, active } = p
  const [pickBase, setPickBase] = useState(false)
  const nodes = useMemo(() => group(files), [files])
  const open = comments.filter((c) => c.status === 'open').length
  const commentsOn = (path: string) => comments.filter((c) => c.filePath === path).length
  // Only files in the current view can be viewed, so the denominator is honest.
  const viewedHere = files.filter((f) => viewed.has(f.name)).length
  const rounds = meta.patchsets

  return (
    <aside className="sidebar">
      <header>
        <div className="repo">
          <strong>{meta.repoName}</strong> <span className="dim">{meta.branch}</span>
        </div>
        <div className="row">
          <button onClick={() => p.onDiffStyle(p.diffStyle === 'split' ? 'unified' : 'split')} title="s">{p.diffStyle}</button>
          <button onClick={p.onExport} title="e">copy comments</button>
        </div>
        <div className="tallies">
          <span title="comments awaiting a reply in this view">{open} open</span>
          <span className="dim">·</span>
          <span title="comments in this view">{comments.length} in view</span>
        </div>
        {p.draftsTotal > 0 && (
          <button className="submit-review" onClick={p.onSubmitReview} title="S">
            Submit review · {p.draftsTotal} draft{p.draftsTotal > 1 ? 's' : ''}
            {p.draftsTotal > p.draftsHere && <em> ({p.draftsTotal - p.draftsHere} in other views)</em>}
          </button>
        )}
      </header>

      <section>
        <h3>Review</h3>
        <ul>
          <li className={commit === 'all' ? 'active' : ''} onClick={() => p.onCommit('all')}>
            <span className="mono dim">all</span>
            <span className="name">{meta.base ? `${meta.base} → worktree` : 'HEAD → worktree'}</span>
            <button className="mini" onClick={(e) => { e.stopPropagation(); setPickBase((v) => !v) }} title="change what you are reviewing">
              base
            </button>
          </li>
          {pickBase && (
            <li className="picker">
              <select
                value={meta.base ?? ''}
                onChange={(e) => {
                  p.onBase(e.target.value || null)
                  setPickBase(false)
                }}
              >
                <option value="">working tree only (HEAD)</option>
                {meta.refs.map((r) => (
                  <option key={r} value={r}>since {r}</option>
                ))}
              </select>
            </li>
          )}
          {meta.baseError && <li className="warn">{meta.baseError}</li>}
          {rounds.length === 0 && (
            <li className="disabled" title="press m to mark the current state as reviewed">
              <span className="mono dim">since</span>
              <span className="name">no review rounds yet</span>
              <button className="mini" onClick={(e) => { e.stopPropagation(); p.onMarkReviewed() }} title="m">mark round</button>
            </li>
          )}
          {rounds.map((r, i) => (
            <li key={r.n} className={commit === `since:${r.n}` ? 'active' : ''} onClick={() => p.onCommit(`since:${r.n}`)} title={new Date(r.at).toLocaleString()}>
              <span className="mono dim">since {r.n}</span>
              <span className="name">{i === rounds.length - 1 ? 'latest round' : `round ${r.n}`} · {ago(r.at)}</span>
              {i === rounds.length - 1 && (
                <button className="mini" onClick={(e) => { e.stopPropagation(); p.onMarkReviewed() }} title="m">mark round</button>
              )}
            </li>
          ))}
        </ul>
      </section>

      {meta.commits.length > 0 && (
        <section>
          <h3>Commits</h3>
          <ul>
            {meta.commits.map((c) => (
              <li key={c.sha} className={commit === c.sha ? 'active' : ''} onClick={() => p.onCommit(c.sha)} title={`${c.author} · ${new Date(c.date).toLocaleString()}`}>
                <span className="mono dim">{c.short}</span>
                <span className="name">{c.subject}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="files">
        <h3>
          Files <span className="dim">{viewedHere} of {files.length} viewed</span>
        </h3>
        <div className="filter-row">
          <input
            className="file-filter"
            placeholder="filter files  ( / )"
            value={p.filter}
            onChange={(e) => p.onFilter(e.target.value)}
            onKeyDown={(e) => e.key === 'Escape' && (e.currentTarget.blur(), p.onFilter(''))}
          />
          {p.filter && (
            <button className="mini" onClick={() => p.onFilter('')} title="clear filter">
              {files.length}/{p.totalFiles} ✕
            </button>
          )}
        </div>
        {nodes.map((node) => (
          <div key={node.dir} className="dirgroup">
            {node.dir && <div className="dirname mono" title={node.dir}>{node.dir}/</div>}
            <ul>
              {node.files.map((f) => {
                const n = commentsOn(f.name)
                const { add, del } = counts(f)
                return (
                  <li
                    key={f.name}
                    className={`${f.name === active ? 'active' : ''} ${viewed.has(f.name) ? 'viewed' : ''}`}
                    onClick={() => p.onFile(f.name)}
                    title={f.name}
                  >
                    <span className={`type type-${f.type}`}>{f.type[0].toUpperCase()}</span>
                    <span className="name">{node.dir ? f.name.slice(node.dir.length + 1) : f.name}</span>
                    {n > 0 && <span className="badge">{n}</span>}
                    <span className="delta mono">
                      {add > 0 && <span className="add">+{add}</span>}
                      {del > 0 && <span className="del">−{del}</span>}
                    </span>
                  </li>
                )
              })}
            </ul>
          </div>
        ))}
        {meta.excluded.length > 0 && (
          <p className="excluded dim">Hidden by config: {meta.excluded.join(', ')}</p>
        )}
        {meta.environments.length > 0 && (
          <p className="excluded dim">
            {meta.environments.map((e) => (
              <span key={e.name} className="env-line" title={e.detail || 'no interpreter resolved'}>
                {e.name} → <span className="mono">{e.detail ? e.detail.replace(/^.*\/([^/]+\/bin\/[^/]+)$/, '$1') : 'default'}</span>
              </span>
            ))}
          </p>
        )}
      </section>
      <footer className="dim">press <kbd>?</kbd> for keys</footer>
    </aside>
  )
}
