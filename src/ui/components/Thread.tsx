import { useEffect, useState } from 'react'
import type { Comment } from '../../types'
import { CommentBox } from './CommentBox'
import { Markdown } from './Markdown'
import { agentPrompt } from '../agentPrompt'

interface Props {
  comment: Comment
  onUpdate: (id: string, fields: { body?: string; status?: Comment['status'] }) => void
  onReply: (id: string, body: string) => void
  onDelete: (id: string) => void
}

const ago = (t: number) => {
  const s = Math.round((Date.now() - t) / 1000)
  if (s < 60) return 'just now'
  if (s < 3600) return `${Math.floor(s / 60)}m ago`
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`
  return `${Math.floor(s / 86400)}d ago`
}

/** Stroke icons for the thread's quiet actions; labelled by the button that holds them. */
const Icon = ({ d }: { d: string }) => (
  <svg aria-hidden="true" width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
    <path d={d} />
  </svg>
)
const EDIT = 'M11 2.5l2.5 2.5L6 12.5 3 13l.5-3z'
const COPY = 'M6.5 5h5A1.5 1.5 0 0 1 13 6.5v5a1.5 1.5 0 0 1-1.5 1.5h-5A1.5 1.5 0 0 1 5 11.5v-5A1.5 1.5 0 0 1 6.5 5zM3 10.5V4a1 1 0 0 1 1-1h6.5'
const TRASH = 'M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.5 8.5h6l.5-8.5'
const CHECK = 'M3 8.5l3.2 3.2L13 5'

const where = (c: Comment) => (c.lineNumber === 0 ? 'whole file' : c.startLine ? `lines ${c.startLine}–${c.lineNumber}` : `line ${c.lineNumber}`)

export function Thread({ comment: c, onUpdate, onReply, onDelete }: Props) {
  const [mode, setMode] = useState<'view' | 'edit' | 'reply'>('view')
  // Delete throws away writing, with no undo, from a row of five buttons. Ask
  // once — the second click on the same button is the confirmation.
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [copied, setCopied] = useState(false)
  const resolved = c.status === 'resolved'
  const draft = c.status === 'draft'
  // A settled thread is history: it should not keep taking up the diff. Still
  // collapsible by hand, because a long thread you have read is in the way too.
  const [collapsed, setCollapsed] = useState(resolved)

  // Resolving folds the thread away; reopening brings it back.
  useEffect(() => setCollapsed(resolved), [resolved])

  // one word for where the thread stands, said first: it is what a reviewer scans for
  const status = draft ? 'draft' : resolved ? 'resolved' : 'open'
  const chip = <span className={`thread-status ${status}`}>{status === 'open' ? 'Open' : status === 'draft' ? 'Draft' : 'Resolved'}</span>

  if (collapsed) {
    return (
      <div
        className={`thread collapsed ${status}`}
        id={`comment-${c.id}`}
        onClick={() => setCollapsed(false)}
        title="Show this comment"
      >
        <button className="thread-toggle" aria-label="Show this comment">▸</button>
        {chip}
        <span className="thread-where">{where(c)}</span>
        <span className="summary">{c.body}</span>
        {c.replies.length > 0 && <span className="dim">{c.replies.length} {c.replies.length === 1 ? 'reply' : 'replies'}</span>}
      </div>
    )
  }

  return (
    <div className={`thread ${status}`} id={`comment-${c.id}`}>
      <div className="thread-head">
        <button className="thread-toggle" onClick={() => setCollapsed(true)} title="Hide this comment" aria-label="Hide this comment">▾</button>
        {chip}
        <span className="thread-where">{where(c)}</span>
        <span className="dim">{ago(c.createdAt)}</span>
        {/* The actions that are not the point of a thread: reached, not read. */}
        <span className="thread-tools">
          <button onClick={() => setMode('edit')} title="Edit this comment" aria-label="Edit this comment"><Icon d={EDIT} /></button>
          <button
            onClick={() => navigator.clipboard.writeText(agentPrompt([c])).then(() => setCopied(true), () => {})}
            onBlur={() => setCopied(false)}
            title="Copy this comment as a Markdown prompt for a coding agent"
            aria-label="Copy this comment as a prompt for a coding agent"
          >
            {copied ? 'Copied' : <Icon d={COPY} />}
          </button>
          <button
            className="danger"
            onClick={() => (confirmDelete ? onDelete(c.id) : setConfirmDelete(true))}
            onBlur={() => setConfirmDelete(false)}
            title={confirmDelete ? 'Click again to delete this comment for good' : 'Delete this comment'}
            aria-label={confirmDelete ? 'Delete this comment for good' : 'Delete this comment'}
          >
            {confirmDelete ? 'Delete for good?' : <Icon d={TRASH} />}
          </button>
        </span>
      </div>
      <div className="msg">
        {mode === 'edit' ? (
          <CommentBox initial={c.body} submitLabel="Save" onSubmit={(body) => { onUpdate(c.id, { body }); setMode('view') }} onCancel={() => setMode('view')} />
        ) : (
          <Markdown className="body" text={c.body} />
        )}
      </div>
      {c.replies.map((r) => (
        <div className="msg reply" key={r.id}>
          <div className="meta"><b>{r.author}</b> <span className="dim">{ago(r.createdAt)}</span></div>
          <Markdown className="body" text={r.body} />
        </div>
      ))}
      {mode === 'reply' ? (
        <div className="thread-foot">
          <CommentBox placeholder="Reply…" submitLabel="Reply" onSubmit={(body) => { onReply(c.id, body); setMode('view') }} onCancel={() => setMode('view')} />
        </div>
      ) : (
        <div className="thread-foot row">
          {/* Looks like the field it opens: replying is one click and then typing,
              and the box that takes its place holds as many lines as the reply needs. */}
          <button className="reply-field" onClick={() => setMode('reply')}>Reply…</button>
          {draft && <button className="primary" onClick={() => onUpdate(c.id, { status: 'open' })}>Submit</button>}
          {resolved ? (
            <button onClick={() => onUpdate(c.id, { status: 'open' })}>Reopen</button>
          ) : (
            <button className="resolve" onClick={() => onUpdate(c.id, { status: 'resolved' })}><Icon d={CHECK} />Resolve</button>
          )}
        </div>
      )}
    </div>
  )
}
