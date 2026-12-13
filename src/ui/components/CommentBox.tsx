import { useEffect, useRef, useState } from 'react'

interface Props {
  /** what this comment will attach to, e.g. "Commenting on lines 121–127" */
  heading?: string
  placeholder?: string
  initial?: string
  submitLabel?: string
  onSubmit: (body: string) => void
  onCancel: () => void
}

export function CommentBox({ heading, placeholder, initial = '', submitLabel = 'Comment', onSubmit, onCancel }: Props) {
  const [body, setBody] = useState(initial)
  const ref = useRef<HTMLTextAreaElement>(null)
  useEffect(() => ref.current?.focus(), [])

  const submit = () => body.trim() && onSubmit(body.trim())

  return (
    <div className="comment-box">
      {heading && <div className="comment-box-heading">{heading}</div>}
      <textarea
        ref={ref}
        rows={3}
        value={body}
        placeholder={placeholder}
        aria-label={heading ?? placeholder ?? 'Comment'}
        onChange={(e) => setBody(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && (e.metaKey || e.ctrlKey || e.shiftKey)) {
            e.preventDefault()
            submit()
          }
          if (e.key === 'Escape') onCancel()
        }}
      />
      <div className="comment-box-foot">
        {/* said here rather than in the placeholder, which is gone at the first keystroke */}
        <span className="dim"><kbd>⇧</kbd> <kbd>↵</kbd> post · <kbd>Esc</kbd> cancel</span>
        <span className="row">
          <button className="quiet" onClick={onCancel}>Cancel</button>
          <button className="primary" disabled={!body.trim()} onClick={submit}>{submitLabel}</button>
        </span>
      </div>
    </div>
  )
}
