import { useEffect, useRef, useState } from 'react'
import type { Comment } from '../../types'
import { CommentBox } from './CommentBox'
import { Markdown } from './Markdown'
import { Avatar, IconButton, StatusChip } from './ui'
import { Icon } from '../icons'
import { agentPrompt } from '../agentPrompt'
import { ago } from '../ago'

interface Props {
  comment: Comment
  onUpdate: (id: string, fields: { body?: string; status?: Comment['status'] }) => void
  onReply: (id: string, body: string) => void
  onDelete: (id: string) => void
}

const where = (c: Comment) => (c.lineNumber === 0 ? 'whole file' : c.startLine ? `lines ${c.startLine}–${c.lineNumber}` : `line ${c.lineNumber}`)

/** the reviewer posts as "you"; an agent or a script keeps the name it replied under */
const who = (author: string) => (author.trim().toLowerCase() === 'you' ? 'You' : author)

/** how old, with the exact time a hover away */
const Age = ({ at }: { at: number }) => (
  <span className="thread-age" title={new Date(at).toLocaleString()}>
    {ago(at)}
  </span>
)

export function Thread({ comment: c, onUpdate, onReply, onDelete }: Props) {
  const [mode, setMode] = useState<'view' | 'edit' | 'reply'>('view')
  // Delete throws away writing, with no undo, from a row of four buttons. Ask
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

  // the word "Copied" answers the click; it is not a state worth keeping on screen
  useEffect(() => {
    if (!copied) return
    const t = setTimeout(() => setCopied(false), 1600)
    return () => clearTimeout(t)
  }, [copied])

  // folding by hand removes the control that was pressed: put the keyboard on
  // the one that undoes it, so Enter, Enter is a round trip rather than a
  // trip back to the top of the page
  const root = useRef<HTMLDivElement>(null)
  const refocus = useRef(false)
  useEffect(() => {
    if (!refocus.current) return
    refocus.current = false
    const el = root.current
    const now = document.activeElement
    // only when focus went down with the control, never away from somewhere the reviewer has moved on to
    if (!el || (now && now !== document.body && !el.contains(now))) return
    if (collapsed) el.focus()
    else el.querySelector<HTMLElement>('.thread-fold')?.focus()
  }, [collapsed])
  const fold = (to: boolean) => {
    refocus.current = true
    setCollapsed(to)
  }

  // one word for where the thread stands: it is what a reviewer scans for
  const status = draft ? 'draft' : resolved ? 'resolved' : 'open'

  if (collapsed) {
    return (
      <div
        ref={root}
        className={`thread collapsed ${status}`}
        id={`comment-${c.id}`}
        role="button"
        tabIndex={0}
        aria-expanded={false}
        title="Show this comment"
        onClick={() => fold(false)}
        onKeyDown={(e) => {
          if (e.target !== e.currentTarget || (e.key !== 'Enter' && e.key !== ' ')) return
          e.preventDefault()
          fold(false)
        }}
      >
        <Icon.caretRight className="thread-caret" size={13} aria-hidden="true" />
        <Avatar name="you" size={18} />
        <StatusChip status={c.status} />
        <span className="thread-where">{where(c)}</span>
        <span className="summary">{c.body}</span>
        {c.replies.length > 0 && <span className="thread-replies">{c.replies.length} {c.replies.length === 1 ? 'reply' : 'replies'}</span>}
      </div>
    )
  }

  return (
    <div ref={root} className={`thread ${status}`} id={`comment-${c.id}`}>
      <div className="thread-head">
        <Avatar name="you" />
        <b className="thread-author">You</b>
        <Age at={c.createdAt} />
        <StatusChip status={c.status} />
        <span className="thread-where">{where(c)}</span>
        {/* The actions that are not the point of a thread: reached, not read. */}
        <span className="thread-tools">
          <IconButton icon={Icon.edit} label="Edit this comment" onClick={() => setMode('edit')} />
          {/* one element in both states, so the keyboard stays on it while it answers in words */}
          <button
            type="button"
            className={copied ? 'thread-said thread-copied' : 'icon-btn'}
            onClick={() => navigator.clipboard.writeText(agentPrompt([c])).then(() => setCopied(true), () => {})}
            onBlur={() => setCopied(false)}
            title="Copy this comment as a Markdown prompt for a coding agent"
            aria-label="Copy this comment as a prompt for a coding agent"
          >
            {copied ? (
              <>
                <Icon.check size={14} weight="bold" />
                Copied
              </>
            ) : (
              <Icon.copy />
            )}
          </button>
          <button
            type="button"
            className={confirmDelete ? 'thread-said thread-confirm' : 'icon-btn thread-delete'}
            onClick={() => (confirmDelete ? onDelete(c.id) : setConfirmDelete(true))}
            onBlur={() => setConfirmDelete(false)}
            title={confirmDelete ? 'Click again to delete this comment for good' : 'Delete this comment'}
            aria-label={confirmDelete ? 'Delete this comment for good' : 'Delete this comment'}
          >
            {confirmDelete ? 'Delete for good?' : <Icon.trash />}
          </button>
          <IconButton icon={Icon.caretUp} className="thread-fold" label="Hide this comment" aria-expanded={true} onClick={() => fold(true)} />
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
          <Avatar name={r.author} />
          <div className="reply-main">
            <div className="meta">
              <b>{who(r.author)}</b> <Age at={r.createdAt} />
            </div>
            <Markdown className="body" text={r.body} />
          </div>
        </div>
      ))}
      {mode === 'reply' ? (
        <div className="thread-foot">
          <CommentBox placeholder="Reply…" submitLabel="Reply" onSubmit={(body) => { onReply(c.id, body); setMode('view') }} onCancel={() => setMode('view')} />
        </div>
      ) : (
        <div className="thread-foot">
          {draft && <p className="thread-note">Only you can see a draft until you submit it.</p>}
          <div className="thread-actions">
            {/* Looks like the field it opens: replying is one click and then typing,
                and the box that takes its place holds as many lines as the reply needs. */}
            <button type="button" className="reply-field" onClick={() => setMode('reply')}>
              <Icon.reply size={14} />
              Reply…
            </button>
            {draft && (
              <button type="button" className="primary" onClick={() => onUpdate(c.id, { status: 'open' })}>
                <Icon.submit size={15} />
                Submit
              </button>
            )}
            {resolved ? (
              <button type="button" onClick={() => onUpdate(c.id, { status: 'open' })}>
                <Icon.reopen size={15} />
                Reopen
              </button>
            ) : (
              <button type="button" className="good" onClick={() => onUpdate(c.id, { status: 'resolved' })}>
                <Icon.check size={15} />
                Resolve
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
