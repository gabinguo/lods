import { useEffect, useRef } from 'react'
import type { Comment } from '../../types'

interface Props {
  at: { x: number; y: number }
  threads: Comment[]
  /** the thread the reviewer is on, so the list says where they are */
  current: string | null
  onPick: (index: number) => void
  onClose: () => void
}

/**
 * Pick a comment by what it says. Walking with the chevrons is faster once you
 * know the file; this is for the file you have not read yet, where "line 214"
 * means nothing and the first words of the thread mean everything.
 */
export function CommentMenu({ at, threads, current, onPick, onClose }: Props) {
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const dismiss = (e: Event) => {
      if (!ref.current?.contains(e.target as Node)) onClose()
    }
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    document.addEventListener('pointerdown', dismiss, true)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', dismiss, true)
      document.removeEventListener('keydown', onKey)
    }
  }, [onClose])

  // Open under the pill, pulled back from the edges it would otherwise cross.
  const width = 320
  const x = Math.max(8, Math.min(at.x - width / 2, window.innerWidth - width - 8))
  const y = Math.max(8, Math.min(at.y, window.innerHeight - Math.min(threads.length * 30 + 40, 320)))

  return (
    <div className="symbol-menu comment-menu" style={{ left: x, top: y, width }} ref={ref}>
      <div className="symbol-menu-title">{threads.length} comments in this file</div>
      {threads.map((c, i) => (
        <button key={c.id} onClick={() => onPick(i)} title={c.body} aria-current={c.id === current ? 'true' : undefined}>
          <span className="mono dim">{c.lineNumber === 0 ? 'file' : c.startLine ? `${c.startLine}–${c.lineNumber}` : c.lineNumber}</span>
          <span className="preview">{c.body}</span>
          {c.status === 'draft' && <span className="tag draft-tag">draft</span>}
          {c.status === 'resolved' && <span className="tag">resolved</span>}
        </button>
      ))}
    </div>
  )
}
