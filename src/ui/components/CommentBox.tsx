import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { Icon } from '../icons'
import { Markdown } from './Markdown'

interface Props {
  /** what this comment will attach to, e.g. "Commenting on lines 121–127" */
  heading?: string
  placeholder?: string
  initial?: string
  submitLabel?: string
  onSubmit: (body: string) => void
  onCancel: () => void
}

type Tab = 'write' | 'preview'

/** a heading such as "Commenting on lines 50–52": the words in the text face, the place they name in the code face */
function Heading({ text }: { text: string }) {
  const at = text.indexOf(' on ')
  if (at < 0) return <>{text}</>
  return (
    <>
      {text.slice(0, at + 4)}
      <span className="mono">{text.slice(at + 4)}</span>
    </>
  )
}

// field-sizing grows the field in CSS; a browser without it gets the same from the effect below
const SIZES_ITSELF = typeof CSS !== 'undefined' && CSS.supports('field-sizing', 'content')

export function CommentBox({ heading, placeholder, initial = '', submitLabel = 'Comment', onSubmit, onCancel }: Props) {
  const [body, setBody] = useState(initial)
  // the tabs sit in the head row, so only a box with a heading (a new comment) offers a preview
  const [tab, setTab] = useState<Tab>('write')
  // the preview keeps the height the text had, so flipping tabs does not make the card jump
  const [previewHeight, setPreviewHeight] = useState(0)
  const ref = useRef<HTMLTextAreaElement>(null)
  const id = useId()
  useEffect(() => ref.current?.focus(), [])

  const sized = useRef<number | null>(null)
  useLayoutEffect(() => {
    const t = ref.current
    if (SIZES_ITSELF || !t || t.hidden) return
    // a height the reviewer dragged the field to is theirs: stop once it is not the last one set here
    if (sized.current !== null && t.offsetHeight !== sized.current) return
    t.style.height = 'auto'
    t.style.height = `${t.scrollHeight + t.offsetHeight - t.clientHeight}px`
    sized.current = t.offsetHeight
  }, [body, tab])

  const submit = () => body.trim() && onSubmit(body.trim())

  const show = (next: Tab) => {
    if (next === tab) return
    if (next === 'preview') setPreviewHeight(ref.current?.offsetHeight ?? 0)
    setTab(next)
  }

  const tabButton = (t: Tab, label: string) => (
    <button
      type="button"
      role="tab"
      id={`${id}-${t}`}
      aria-selected={tab === t}
      aria-controls={`${id}-panel`}
      tabIndex={tab === t ? 0 : -1}
      className={tab === t ? 'on' : undefined}
      onClick={(e) => {
        show(t)
        // on a click Safari leaves focus where it was; in the field that is about to hide,
        // it would fall to the page, and the next letter typed would be a review shortcut
        e.currentTarget.focus()
      }}
    >
      {label}
    </button>
  )

  return (
    <div
      className="comment-box"
      onKeyDown={(e) => {
        if (e.key === 'Enter' && (e.metaKey || e.ctrlKey || e.shiftKey)) {
          e.preventDefault()
          submit()
        } else if (e.key === 'Escape') {
          // the cancel is all this key meant: not also the review's own Escape behind the box
          e.stopPropagation()
          onCancel()
        } else if (e.target !== ref.current && e.key.length === 1 && !e.metaKey && !e.ctrlKey && !e.altKey) {
          // typing on a tab or a button here is typing meant for the comment: the
          // review's single-key shortcuts must not hear it, and S would submit the review
          e.stopPropagation()
        }
      }}
    >
      {heading && (
        <div className="comment-box-head">
          <span className="comment-box-heading">
            <Heading text={heading} />
          </span>
          <div
            className="segmented comment-box-tabs"
            role="tablist"
            aria-label="Comment"
            onKeyDown={(e) => {
              const next: Tab | null =
                e.key === 'Home' ? 'write' : e.key === 'End' ? 'preview' : e.key === 'ArrowLeft' || e.key === 'ArrowRight' ? (tab === 'write' ? 'preview' : 'write') : null
              if (!next) return
              e.preventDefault()
              show(next)
              // focus follows the selection, as in any tab list
              document.getElementById(`${id}-${next}`)?.focus()
            }}
          >
            {tabButton('write', 'Write')}
            {tabButton('preview', 'Preview')}
          </div>
        </div>
      )}
      <div className="comment-box-body" id={`${id}-panel`} role={heading ? 'tabpanel' : undefined} aria-labelledby={heading ? `${id}-${tab}` : undefined}>
        <textarea
          ref={ref}
          rows={3}
          hidden={tab === 'preview'}
          value={body}
          placeholder={placeholder}
          aria-label={heading ?? placeholder ?? 'Comment'}
          onChange={(e) => setBody(e.target.value)}
        />
        {tab === 'preview' && (
          <div className="comment-box-preview" style={previewHeight ? { minHeight: previewHeight } : undefined}>
            {body.trim() ? <Markdown className="body" text={body} /> : <p className="comment-box-empty">Nothing to preview</p>}
          </div>
        )}
      </div>
      <div className="comment-box-foot">
        <span className="comment-box-md" title="Read as Markdown: code spans and fenced blocks, bold, italics, links and lists">
          <Icon.markdown size={16} aria-hidden="true" />
          Markdown
        </span>
        {/* said here rather than in the placeholder, which is gone at the first keystroke */}
        <span className="comment-box-keys">
          <kbd>⇧</kbd>
          <kbd>↵</kbd> post <kbd>Esc</kbd> cancel
        </span>
        <span className="comment-box-actions">
          <button type="button" className="ghost" onClick={onCancel}>
            Cancel
          </button>
          <button type="button" className="primary" disabled={!body.trim()} onClick={submit}>
            {submitLabel}
          </button>
        </span>
      </div>
    </div>
  )
}
