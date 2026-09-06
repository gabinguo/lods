import { useState } from 'react'
import type { Comment } from '../../types'
import { CommentBox } from './CommentBox'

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

export function Thread({ comment: c, onUpdate, onReply, onDelete }: Props) {
  const [mode, setMode] = useState<'view' | 'edit' | 'reply'>('view')
  const resolved = c.status === 'resolved'
  const draft = c.status === 'draft'

  return (
    <div className={`thread ${resolved ? 'resolved' : ''} ${draft ? 'draft' : ''}`} id={`comment-${c.id}`}>
      <div className="msg">
        <div className="meta"><b>you</b> <span className="dim">{c.startLine ? `lines ${c.startLine}–${c.lineNumber}` : `line ${c.lineNumber}`}</span> <span className="dim">{ago(c.createdAt)}</span>{draft && <span className="tag draft-tag">draft</span>}{resolved && <span className="tag">resolved</span>}</div>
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
          <button onClick={() => onUpdate(c.id, { status: resolved ? 'open' : 'resolved' })}>{resolved ? 'reopen' : 'resolve'}</button>
          <button className="danger" onClick={() => onDelete(c.id)}>delete</button>
        </div>
      )}
    </div>
  )
}
