import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { Comment } from '../../types'
import { CommentBox } from './CommentBox'
import { Markdown } from './Markdown'
import { Avatar, IconButton, StatusChip } from './ui'
import { Icon } from '../icons'
import { agentPrompt } from '../agentPrompt'
import { ago } from '../ago'
import { holdKeys, readDraft, readOpen, writeOpen } from '../drafts'
import { focusThread } from '../pageFocus'
import { where } from '../where'
import { answer, who } from '../replies'
import type { Placed } from '../anchor'

interface Props {
  comment: Placed
  /** the one ] landed on, which r, e and Shift+R act on */
  current?: boolean
  /** a rejected promise means the text was not saved, and the box keeps it */
  onUpdate: (id: string, fields: { body?: string; status?: Comment['status'] }) => unknown
  onReply: (id: string, body: string) => unknown
  onDelete: (id: string) => void
}

/** how old, with the exact time a hover away */
const Age = ({ at }: { at: number }) => (
  <span className="thread-age" title={new Date(at).toLocaleString()}>
    {ago(at)}
  </span>
)

export function Thread({ comment: c, current, onUpdate, onReply, onDelete }: Props) {
  // a reply or an edit left half-written comes back open, wherever the thread was rebuilt
  // and so does one still empty: the card is rebuilt when the rest of its file arrives, and
  // what is typed after the box is gone runs as shortcuts
  const [mode, setModeState] = useState<'view' | 'edit' | 'reply'>(
    () => (readDraft(`edit:${c.id}`) ? 'edit' : readDraft(`reply:${c.id}`) ? 'reply' : readOpen<'edit' | 'reply'>(`thread:${c.id}`) ?? 'view'),
  )
  const show = (m: typeof mode) => {
    setModeState(m)
    writeOpen(`thread:${c.id}`, m === 'view' ? null : m)
  }
  const setMode = (m: typeof mode) => {
    if (m === 'view') focusThread(c.id)
    else holdKeys(`${m}:${c.id}`)
    show(m)
  }
  /** close the box while its text is saved; a save that fails brings it back */
  const send = (m: 'edit' | 'reply', saved: unknown) => {
    setMode('view')
    return Promise.resolve(saved).catch((e) => {
      show(m)
      throw e
    })
  }
  // Delete throws away writing, with no undo, from a row of four buttons. Ask
  // once — the second click on the same button is the confirmation.
  const [confirmDelete, setConfirmDelete] = useState(false)
  // what the last copy did: the clipboard can refuse, and a click that does nothing reads as copied
  const [copied, setCopied] = useState<false | 'ok' | 'failed'>(false)
  const resolved = c.status === 'resolved'
  const draft = c.status === 'draft'
  // A settled thread is history: it should not keep taking up the diff. Still
  // collapsible by hand, because a long thread you have read is in the way too.
  const [collapsed, setCollapsed] = useState(resolved && mode === 'view')

  // r and e from the keyboard, aimed at this thread by the review: heard from the moment it is on screen
  useLayoutEffect(() => {
    const on = (e: Event) => {
      const d = (e as CustomEvent<{ id: string; mode: 'reply' | 'edit' }>).detail
      if (d.id !== c.id) return
      setCollapsed(false)
      setMode(d.mode)
    }
    window.addEventListener('lods:thread', on)
    return () => window.removeEventListener('lods:thread', on)
  }, [c.id])

  // Resolving folds the thread away; reopening brings it back.
  const was = useRef(resolved)
  useEffect(() => {
    if (was.current === resolved) return
    was.current = resolved
    setCollapsed(resolved)
  }, [resolved])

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

  const last = answer(c)
  // the thread sits where its code was: unless it says so, it reads as being about what is there now
  const outdated = c.outdated && (
    <span className="chip chip-outdated" title="The code this was written about has changed since">Outdated</span>
  )

  if (collapsed) {
    return (
      <div
        ref={root}
        className={`thread collapsed ${status}${current ? ' is-current' : ''}`}
        aria-current={current || undefined}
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
        <Avatar name={c.author || 'you'} size={18} />
        <StatusChip status={c.status} />
        {outdated}
        <span className="thread-where">{where(c)}</span>
        <span className="summary">{c.body}</span>
        {last ? (
          <span className="summary thread-answer">{who(last.author)}: {last.body}</span>
        ) : c.replies.length > 0 && (
          <span className="thread-replies">{c.replies.length} {c.replies.length === 1 ? 'reply' : 'replies'}</span>
        )}
      </div>
    )
  }

  return (
    <div ref={root} className={`thread ${status}${current ? ' is-current' : ''}`} aria-current={current || undefined} id={`comment-${c.id}`} role="group" aria-label={`Comment by ${who(c.author || 'you')} on ${where(c)}`} tabIndex={-1}>
      <div className="thread-head">
        <Avatar name={c.author || 'you'} />
        <b className="thread-author">{who(c.author || 'you')}</b>
        <Age at={c.createdAt} />
        {/* open is what a thread is unless it says otherwise; the line is the one it sits under */}
        {status !== 'open' && <StatusChip status={c.status} />}
        {outdated}
        {c.startLine && !c.outdated && <span className="thread-where">{where(c)}</span>}
        {/* The actions that are not the point of a thread: reached, not read. */}
        <span className="thread-tools">
          <IconButton icon={Icon.edit} label="Edit this comment" onClick={() => setMode('edit')} />
          {/* one element in both states, so the keyboard stays on it while it answers in words */}
          <button
            type="button"
            className={copied === 'ok' ? 'thread-said thread-copied' : copied === 'failed' ? 'thread-said thread-confirm' : 'icon-btn'}
            onClick={() => navigator.clipboard.writeText(agentPrompt([c])).then(() => setCopied('ok'), () => setCopied('failed'))}
            onBlur={() => setCopied(false)}
            title="Copy this comment as a Markdown prompt for a coding agent"
            aria-label="Copy this comment as a prompt for a coding agent"
          >
            {copied === 'ok' ? (
              <>
                <Icon.check size={14} weight="bold" />
                Copied
              </>
            ) : copied === 'failed' ? (
              'Could not copy'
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
      {c.outdated && c.lineContent.trim() && <pre className="thread-code mono" aria-label="The code this was written about">{c.lineContent}</pre>}
      <div className="msg">
        {mode === 'edit' ? (
          <CommentBox draftKey={`edit:${c.id}`} initial={c.body} submitLabel="Save" onSubmit={(body) => send('edit', onUpdate(c.id, { body }))} onCancel={() => setMode('view')} />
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
          <CommentBox draftKey={`reply:${c.id}`} placeholder="Reply…" submitLabel={resolved ? 'Reply and reopen' : 'Reply'} onSubmit={(body) => send('reply', onReply(c.id, body))} onCancel={() => setMode('view')} />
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
              <button type="button" onClick={() => onUpdate(c.id, { status: 'resolved' })}>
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
