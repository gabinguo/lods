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
      {heading && <div className="comment-box-heading dim">{heading}</div>}
      <textarea
        ref={ref}
        rows={3}
        value={body}
        placeholder={placeholder}
        onChange={(e) => setBody(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && (e.metaKey || e.ctrlKey || e.shiftKey)) {
            e.preventDefault()
            submit()
          }
          if (e.key === 'Escape') onCancel()
        }}
      />
      <div className="row">
        <button onClick={onCancel}>Cancel</button>
        <button className="primary" disabled={!body.trim()} onClick={submit}>{submitLabel}</button>
      </div>
    </div>
  )
}
