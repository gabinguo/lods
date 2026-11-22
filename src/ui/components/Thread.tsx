import { useEffect, useState } from 'react'
import type { Comment } from '../../types'
import { CommentBox } from './CommentBox'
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

  if (collapsed) {
    return (
      <div
        className={`thread collapsed ${resolved ? 'resolved' : ''} ${draft ? 'draft' : ''}`}
        id={`comment-${c.id}`}
        onClick={() => setCollapsed(false)}
        title="Show this comment"
      >
        <button className="thread-toggle" aria-label="Show this comment">▸</button>
        <span className="dim">{where(c)}</span>
        <span className="summary">{c.body}</span>
        {c.replies.length > 0 && <span className="dim">{c.replies.length} {c.replies.length === 1 ? 'reply' : 'replies'}</span>}
        {draft && <span className="tag draft-tag">draft</span>}
        {resolved && <span className="tag">resolved</span>}
      </div>
    )
  }

  return (
    <div className={`thread ${resolved ? 'resolved' : ''} ${draft ? 'draft' : ''}`} id={`comment-${c.id}`}>
      <div className="msg">
        <div className="meta">
          <button className="thread-toggle" onClick={() => setCollapsed(true)} title="Hide this comment" aria-label="Hide this comment">▾</button>
          <b>you</b> <span className="dim">{where(c)}</span> <span className="dim">{ago(c.createdAt)}</span>
          {draft && <span className="tag draft-tag">draft</span>}
          {resolved && <span className="tag">resolved</span>}
        </div>
        {mode === 'edit' ? (
          <CommentBox initial={c.body} submitLabel="Save" onSubmit={(body) => { onUpdate(c.id, { body }); setMode('view') }} onCancel={() => setMode('view')} />
        ) : (
          <div className="body">{c.body}</div>
        )}
      </div>
      {c.replies.map((r) => (
        <div className="msg reply" key={r.id}>
          <div className="meta"><b>{r.author}</b> <span className="dim">{ago(r.createdAt)}</span></div>
          <div className="body">{r.body}</div>
        </div>
      ))}
      {mode === 'reply' ? (
        <CommentBox placeholder="Reply…" submitLabel="Reply" onSubmit={(body) => { onReply(c.id, body); setMode('view') }} onCancel={() => setMode('view')} />
      ) : (
        <div className="row actions">
          {draft && <button className="primary" onClick={() => onUpdate(c.id, { status: 'open' })}>submit</button>}
          <button onClick={() => setMode('reply')}>reply</button>
          <button onClick={() => setMode('edit')}>edit</button>
          <button
            onClick={() => navigator.clipboard.writeText(agentPrompt([c])).then(() => setCopied(true), () => {})}
            onBlur={() => setCopied(false)}
            title="Copy this comment as a Markdown prompt for a coding agent"
          >
            {copied ? 'copied' : 'copy'}
          </button>
          <button onClick={() => onUpdate(c.id, { status: resolved ? 'open' : 'resolved' })}>{resolved ? 'reopen' : 'resolve'}</button>
          <button
            className="danger"
            onClick={() => (confirmDelete ? onDelete(c.id) : setConfirmDelete(true))}
            onBlur={() => setConfirmDelete(false)}
            title={confirmDelete ? 'Click again to delete this comment for good' : 'Delete this comment'}
          >
            {confirmDelete ? 'delete for good?' : 'delete'}
          </button>
        </div>
      )}
    </div>
  )
}
