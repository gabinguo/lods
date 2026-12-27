import { useEffect, useRef, type ReactNode } from 'react'
import { Icon } from '../icons'

/**
 * a menu or a panel that drops from a control. It closes on Escape,
 * on a click anywhere else, and hands focus back to the control that opened it,
 * so the keyboard is never left on something that just disappeared.
 */
export function Dropdown({
  open,
  onClose,
  anchor,
  align = 'left',
  above = false,
  label,
  role = 'menu',
  className = '',
  children,
}: {
  open: boolean
  onClose: () => void
  anchor: React.RefObject<HTMLElement | null>
  align?: 'left' | 'right'
  /** opens upwards, for a control at the foot of the page */
  above?: boolean
  label: string
  role?: 'menu' | 'dialog'
  className?: string
  children: ReactNode
}) {
  const ref = useRef<HTMLDivElement>(null)
  const close = useRef(onClose)
  close.current = onClose
  useEffect(() => {
    if (!open) return
    // a menu puts focus on what is picked now, or its first item, so arrows and Enter work at once; a
    // panel takes focus itself, so Tab walks its actions without one being lit up front
    if (role === 'dialog') ref.current?.focus()
    else (ref.current?.querySelector<HTMLElement>('[aria-checked="true"]') ?? ref.current?.querySelector<HTMLElement>('[role^="menuitem"]'))?.focus()
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node
      if (ref.current?.contains(t) || anchor.current?.contains(t)) return
      close.current()
    }
    // from anywhere, not only inside: the review's keys stay off until this closes
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || (e.target as Element | null)?.closest?.('dialog[open]')) return
      e.preventDefault()
      e.stopPropagation()
      close.current()
      anchor.current?.focus()
    }
    window.addEventListener('pointerdown', onDown, true)
    window.addEventListener('keydown', onKey, true)
    return () => {
      window.removeEventListener('pointerdown', onDown, true)
      window.removeEventListener('keydown', onKey, true)
    }
  }, [open, anchor, role])
  if (!open) return null
  const box = anchor.current?.getBoundingClientRect()
  const style: React.CSSProperties = box
    ? {
        // near the right edge it gets narrower rather than leave the page
        ...(align === 'left' ? { left: box.left, maxWidth: Math.min(460, window.innerWidth - box.left - 8) } : { right: window.innerWidth - box.right }),
        ...(above ? { bottom: window.innerHeight - box.top + 6, maxHeight: Math.min(380, box.top - 14) } : { top: box.bottom + 6 }),
      }
    : {}
  return (
    <div
      ref={ref}
      role={role}
      aria-label={label}
      tabIndex={role === 'dialog' ? -1 : undefined}
      className={`dropdown ${className}`}
      style={style}
      onKeyDown={(e) => {
        if (role !== 'menu' || (e.key !== 'ArrowDown' && e.key !== 'ArrowUp')) return
        e.preventDefault()
        const items = [...(ref.current?.querySelectorAll<HTMLElement>('[role^="menuitem"]') ?? [])]
        const i = items.indexOf(document.activeElement as HTMLElement)
        items[(i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]?.focus()
      }}
    >
      {children}
    </div>
  )
}

export function MenuItem({ on, icon, title, sub, onPick }: { on?: boolean; icon?: ReactNode; title: ReactNode; sub?: ReactNode; onPick: () => void }) {
  return (
    <button type="button" role="menuitemradio" aria-checked={!!on} className={`menu-item${on ? ' on' : ''}`} onClick={onPick}>
      {icon && <span className="menu-icon" aria-hidden="true">{icon}</span>}
      <span className="menu-text">
        <span className="menu-title">{title}</span>
        {sub && <span className="menu-sub">{sub}</span>}
      </span>
      {on && <Icon.check size={14} className="menu-check" aria-hidden="true" />}
    </button>
  )
}
