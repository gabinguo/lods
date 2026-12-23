import { useEffect, useLayoutEffect, useRef } from 'react'
import type { Comment } from '../../types'
import { Icon } from '../icons'
import { StatusChip } from './ui'

interface Props {
  at: { x: number; y: number }
  threads: Comment[]
  /** the thread the reviewer is on, so the list says where they are */
  current: string | null
  onPick: (index: number) => void
  onClose: () => void
}

/** the mark each status wears wherever comments are listed: the side panel draws the same three */
const MARK = { open: Icon.comment, draft: Icon.draft, resolved: Icon.viewed } as const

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

  // a menu opened from the keyboard is used from the keyboard: focus starts on
  // the thread you are on, or the first, and the arrows walk the list
  useEffect(() => {
    const items = [...(ref.current?.querySelectorAll<HTMLButtonElement>('.menu-item') ?? [])]
    ;(items.find((b) => b.getAttribute('aria-current') === 'true') ?? items[0])?.focus()
  }, [])
  const onMenuKey = (e: React.KeyboardEvent) => {
    const items = [...(ref.current?.querySelectorAll<HTMLButtonElement>('.menu-item') ?? [])]
    const i = items.indexOf(document.activeElement as HTMLButtonElement)
    const next = e.key === 'ArrowDown' ? i + 1 : e.key === 'ArrowUp' ? i - 1 : e.key === 'Home' ? 0 : e.key === 'End' ? items.length - 1 : null
    if (next === null) return
    e.preventDefault()
    e.stopPropagation()
    items[(next + items.length) % items.length]?.focus()
  }

  // Open under the pill, pulled back from the edges it would otherwise cross.
  const width = 320
  const x = Math.max(8, Math.min(at.x - width / 2, window.innerWidth - width - 8))
  const y = Math.max(8, Math.min(at.y, window.innerHeight - Math.min(threads.length * 30 + 40, 320)))

  // the card's right edge is one of them: the overview strip past it is drawn
  // above the file header the menu opens from, and would cover its last column
  useLayoutEffect(() => {
    const el = ref.current
    const card = el?.closest('.file')?.getBoundingClientRect()
    if (!el || !card) return
    const r = el.getBoundingClientRect()
    if (r.right > card.right) el.style.left = `${Math.max(8, r.left - (r.right - card.right))}px`
  }, [x])

  return (
    <div className="dropdown comment-menu" role="menu" aria-label="Comments in this file" style={{ left: x, top: y, width }} ref={ref} onKeyDown={onMenuKey}>
      <div className="menu-label">{threads.length} comments in this file</div>
      {threads.map((c, i) => {
        const Mark = MARK[c.status]
        return (
          <button
            key={c.id}
            type="button"
            role="menuitem"
            className={`menu-item${c.id === current ? ' on' : ''}`}
            onClick={() => onPick(i)}
            title={c.body}
            aria-current={c.id === current ? 'true' : undefined}
          >
            <span className={`menu-icon cm-mark ${c.status}`}>
              <Mark size={15} aria-hidden="true" />
            </span>
            <span className="cm-line mono">{c.lineNumber === 0 ? 'file' : c.startLine ? `${c.startLine}–${c.lineNumber}` : c.lineNumber}</span>
            <span className="cm-preview">{c.body}</span>
            {c.status !== 'open' && <StatusChip status={c.status} />}
          </button>
        )
      })}
    </div>
  )
}
