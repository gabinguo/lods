import type { FileDiffMetadata } from '@pierre/diffs'
import type { Blame, Comment, Meta } from '../../types'
import { ago } from '../ago'
import type { View } from './Sidebar'
import { totalStat } from '../diffStat'

interface Props {
  meta: Meta
  files: FileDiffMetadata[]
  viewed: Set<string>
  /** files read part of the way: how many of their hunks are ticked */
  hunkProgress: Map<string, { done: number; total: number }>
  comments: Comment[]
  draftsTotal: number
  /** the server stopped answering — the review on screen is a snapshot */
  offline: boolean
  /** git blame of the line the cursor is on */
  blame: (Blame & { line: number }) | null
  /** the file under the top of the diff, the one `v` ticks */
  active: string | null
  onToggleViewed: (path: string) => void
  onView: (v: View) => void
  onSubmitReview: () => void
  onHelp: () => void
}

/** The workbench strip along the bottom: what you are reviewing on the left,
 *  how far through it you are on the right. Every number here already drove a
 *  side bar heading; the strip only makes them readable while a panel other
 *  than the Explorer is open. */
export function StatusBar(p: Props) {
  const { add, del } = totalStat(p.files)
  const viewed = p.files.filter((f) => p.viewed.has(f.name)).length
  // a file half read moves the line half a file: progress that only jumps at the
  // last hunk of a long file reads as no progress at all
  const partly = p.files.reduce((sum, f) => { const h = p.hunkProgress.get(f.name); return h ? sum + h.done / h.total : sum }, 0)
  const started = p.files.filter((f) => p.hunkProgress.has(f.name)).length
  const open = p.comments.filter((c) => c.status === 'open').length
  // Nothing to be done means nothing is done: an empty view must not read as a
  // finished review.
  const done = p.files.length > 0 && viewed === p.files.length

  return (
    <footer className={`status-bar${done ? ' all-viewed' : ''}`}>
      {/* A hairline along the top edge of the strip, the way the editor draws
          its own long-running work. It is the same two numbers the button
          beside it already spells out, so it carries no label of its own. */}
      <div className="sb-progress" aria-hidden="true">
        <i style={{ transform: `scaleX(${p.files.length ? (viewed + partly) / p.files.length : 0})` }} />
      </div>
      <button onClick={() => p.onView('review')} title="Review rounds and commits">
        <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3" aria-hidden="true">
          <circle cx="5.2" cy="4.6" r="1.8" /><circle cx="5.2" cy="12" r="1.8" /><circle cx="11.4" cy="4.6" r="1.8" />
          <path d="M5.2 6.4v3.8M11.4 6.4c0 2.6-2.4 3-6.2 3.8" />
        </svg>
        {p.meta.branch}
      </button>
      {p.meta.base && <span className="mono dim">{p.meta.base} → working tree</span>}
      {p.offline && (
        <span className="sb-offline" role="status" title="The lods server is not answering. Nothing you write can be saved until it is back.">
          server not answering
        </span>
      )}
      {!p.offline && p.meta.stale !== false && (
        <span className="sb-offline" role="status" title="lods was rebuilt after this server started, so the page is newer than the server. Stop lods and start it again, or what the new page saves is lost.">
          restart lods: server is out of date
        </span>
      )}
      {p.blame && (
        <span
          className="sb-blame"
          title={p.blame.uncommitted ? `line ${p.blame.line}: not committed yet` : `line ${p.blame.line}: ${p.blame.sha.slice(0, 8)} · ${p.blame.author} · ${new Date(p.blame.time * 1000).toLocaleString()}\n${p.blame.summary}`}
        >
          {p.blame.uncommitted ? 'not committed yet' : `${p.blame.author}, ${ago(p.blame.time * 1000)} · ${p.blame.summary}`}
        </span>
      )}
      <span className="sb-gap" />
      {p.active && (
        <button
          className={`sb-current${p.viewed.has(p.active) ? ' is-viewed' : ''}`}
          onClick={() => p.onToggleViewed(p.active!)}
          title={`${p.active}: ${p.viewed.has(p.active) ? 'viewed' : 'not viewed'}. Toggle viewed  (v)`}
          aria-pressed={p.viewed.has(p.active)}
        >
          {/* drawn, not a ballot-box character: those come from whatever font has them and sit off the baseline */}
          <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <rect x="2.5" y="2.5" width="11" height="11" rx="2" />
            {p.viewed.has(p.active) && <path d="M5.2 8.3l2 2 3.8-4.4" />}
          </svg>
          <span className="mono">{p.active.split('/').pop()}</span>
        </button>
      )}
      <span className="mono" title="lines added and removed in this view">
        <span className="add">+{add}</span> <span className="del">−{del}</span>
      </span>
      <button className="sb-viewed" onClick={() => p.onView('files')} title="Files in this review">
        {done && (
          <svg className="sb-tick" width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M3.2 8.4l3.2 3.2 6.4-7" />
          </svg>
        )}
        {done ? `all ${p.files.length} viewed` : `${viewed}/${p.files.length} viewed${started ? ` · ${started} partly` : ''}`}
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
