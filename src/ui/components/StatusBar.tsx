import type { FileDiffMetadata } from '@pierre/diffs'
import type { Comment, Meta } from '../../types'
import type { View } from './Sidebar'

interface Props {
  meta: Meta
  files: FileDiffMetadata[]
  viewed: Set<string>
  comments: Comment[]
  draftsTotal: number
  /** the server stopped answering — the review on screen is a snapshot */
  offline: boolean
  onView: (v: View) => void
  onSubmitReview: () => void
  onHelp: () => void
}

/** The workbench strip along the bottom: what you are reviewing on the left,
 *  how far through it you are on the right. Every number here already drove a
 *  side bar heading; the strip only makes them readable while a panel other
 *  than the Explorer is open. */
export function StatusBar(p: Props) {
  const add = p.files.reduce((n, f) => n + f.hunks.reduce((m, h) => m + h.additionCount, 0), 0)
  const del = p.files.reduce((n, f) => n + f.hunks.reduce((m, h) => m + h.deletionCount, 0), 0)
  const viewed = p.files.filter((f) => p.viewed.has(f.name)).length
  const open = p.comments.filter((c) => c.status === 'open').length

  return (
    <footer className="status-bar">
      <button onClick={() => p.onView('review')} title="Review rounds and commits">
        <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3" aria-hidden="true">
          <circle cx="5.2" cy="4.6" r="1.8" /><circle cx="5.2" cy="12" r="1.8" /><circle cx="11.4" cy="4.6" r="1.8" />
          <path d="M5.2 6.4v3.8M11.4 6.4c0 2.6-2.4 3-6.2 3.8" />
        </svg>
        {p.meta.branch}
      </button>
      {p.meta.base && <span className="mono dim">{p.meta.base} → worktree</span>}
      {p.offline && (
        <span className="sb-offline" role="status" title="The lods server is not answering. Nothing you write can be saved until it is back.">
          server not answering
        </span>
      )}
      <span className="sb-gap" />
      <span className="mono" title="lines added and removed in this view">
        <span className="add">+{add}</span> <span className="del">−{del}</span>
      </span>
      <button onClick={() => p.onView('files')} title="Files in this review">
        {viewed}/{p.files.length} viewed
      </button>
      <button onClick={() => p.onView('comments')} title="Comments awaiting a reply in this view">
        {open} open
      </button>
      {p.draftsTotal > 0 && (
        <button className="sb-draft" onClick={p.onSubmitReview} title="Publish every draft comment  (Shift+S)">
          {p.draftsTotal} draft{p.draftsTotal > 1 ? 's' : ''} · submit
        </button>
      )}
      <button onClick={p.onHelp} title="Keyboard shortcuts  ( ? )" aria-label="Keyboard shortcuts">?</button>
    </footer>
  )
}
