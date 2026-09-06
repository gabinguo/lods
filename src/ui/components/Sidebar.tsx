import type { FileDiffMetadata } from '@pierre/diffs'
import type { Comment, Meta } from '../../types'
import type { DiffStyle } from '../App'

interface Props {
  meta: Meta
  commit: string
  onCommit: (sha: string) => void
  files: FileDiffMetadata[]
  active: string | null
  viewed: Set<string>
  comments: Comment[]
  onFile: (path: string) => void
  diffStyle: DiffStyle
  onDiffStyle: (s: DiffStyle) => void
  onExport: () => void
  onMarkReviewed: () => void
  onSubmitReview: () => void
  filter: string
  onFilter: (f: string) => void
}

export function Sidebar({ meta, commit, onCommit, files, active, viewed, comments, onFile, diffStyle, onDiffStyle, onExport, onMarkReviewed, onSubmitReview, filter, onFilter }: Props) {
  const drafts = comments.filter((c) => c.status === 'draft').length
  const open = comments.filter((c) => c.status === 'open').length
  const count = (path: string) => comments.filter((c) => c.filePath === path).length
  const q = filter.trim().toLowerCase()
  const shown = q ? files.filter((f) => f.name.toLowerCase().includes(q)) : files
  const rounds = meta.patchsets

  return (
    <aside className="sidebar">
      <header>
        <strong>{meta.repoName}</strong> <span className="dim">{meta.branch}</span>
        <div className="row">
          <button onClick={() => onDiffStyle(diffStyle === 'split' ? 'unified' : 'split')} title="s">{diffStyle}</button>
          <button onClick={onExport} title="e">copy comments</button>
          <span className="dim">{open} open / {comments.length}</span>
        </div>
        {drafts > 0 && (
          <button className="submit-review" onClick={onSubmitReview} title="S">
            Submit review · {drafts} draft{drafts > 1 ? 's' : ''}
          </button>
        )}
      </header>

      <section>
        <h3>Review <span className="dim">{meta.base ? `${meta.base}..HEAD` : 'worktree'}</span></h3>
        <ul>
          <li className={commit === 'all' ? 'active' : ''} onClick={() => onCommit('all')}>
            <span className="mono dim">all</span> {meta.base ? 'whole range + worktree' : 'HEAD → worktree'}
          </li>
          {rounds.length === 0 && (
            <li className="disabled" title="press m to mark the current state as reviewed">
              <span className="mono dim">since</span> no review rounds yet
              <button className="mini" onClick={(e) => { e.stopPropagation(); onMarkReviewed() }} title="m">mark round</button>
            </li>
          )}
          {rounds.map((p, i) => (
            <li key={p.n} className={commit === `since:${p.n}` ? 'active' : ''} onClick={() => onCommit(`since:${p.n}`)} title={new Date(p.at).toLocaleString()}>
              <span className="mono dim">since {p.n}</span> {i === rounds.length - 1 ? 'latest round' : `round ${p.n}`} · {ago(p.at)}
              {i === rounds.length - 1 && (
                <button className="mini" onClick={(e) => { e.stopPropagation(); onMarkReviewed() }} title="m">mark round</button>
              )}
            </li>
          ))}
        </ul>
      </section>
      {meta.base && (
        <section>
          <h3>Commits</h3>
          <ul>
            {meta.commits.map((c) => (
              <li key={c.sha} className={commit === c.sha ? 'active' : ''} onClick={() => onCommit(c.sha)} title={`${c.author} · ${new Date(c.date).toLocaleString()}`}>
                <span className="mono dim">{c.short}</span> {c.subject}
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="files">
        <h3>Files <span className="dim">{viewed.size}/{files.length} viewed</span></h3>
        <input className="file-filter" placeholder="filter files  ( / )" value={filter} onChange={(e) => onFilter(e.target.value)} onKeyDown={(e) => e.key === 'Escape' && (e.currentTarget.blur(), onFilter(''))} />
        <ul>
          {shown.map((f) => {
            const n = count(f.name)
            return (
              <li key={f.name} className={`${f.name === active ? 'active' : ''} ${viewed.has(f.name) ? 'viewed' : ''}`} onClick={() => onFile(f.name)} title={f.name}>
                <span className={`type type-${f.type}`}>{f.type[0].toUpperCase()}</span>
                <span className="name">{f.name}</span>
                {n > 0 && <span className="badge">{n}</span>}
              </li>
            )
          })}
        </ul>
      </section>
      <footer className="dim">press <kbd>?</kbd> for keys</footer>
    </aside>
  )
}

const ago = (t: number) => {
  const m = Math.round((Date.now() - t) / 60000)
  return m < 1 ? 'just now' : m < 60 ? `${m}m ago` : m < 1440 ? `${Math.floor(m / 60)}h ago` : `${Math.floor(m / 1440)}d ago`
}
