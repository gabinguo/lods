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
}

export function Sidebar({ meta, commit, onCommit, files, active, viewed, comments, onFile, diffStyle, onDiffStyle, onExport }: Props) {
  const open = comments.filter((c) => c.status === 'open').length
  const count = (path: string) => comments.filter((c) => c.filePath === path).length

  return (
    <aside className="sidebar">
      <header>
        <strong>{meta.repoName}</strong> <span className="dim">{meta.branch}</span>
        <div className="row">
          <button onClick={() => onDiffStyle(diffStyle === 'split' ? 'unified' : 'split')} title="s">{diffStyle}</button>
          <button onClick={onExport} title="e">copy comments</button>
          <span className="dim">{open} open / {comments.length}</span>
        </div>
      </header>

      {meta.base && (
        <section>
          <h3>Commits <span className="dim">{meta.base}..HEAD</span></h3>
          <ul>
            <li className={commit === 'all' ? 'active' : ''} onClick={() => onCommit('all')}>
              <span className="mono dim">all</span> whole range + worktree
            </li>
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
        <ul>
          {files.map((f) => {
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
