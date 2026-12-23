import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { MenuAt } from '../useSymbols'
import { Icon } from '../icons'

interface Props {
  at: MenuAt
  onDefinition: () => void
  onReferences: () => void
  /** comment on the line; left out where there is nothing to comment on */
  onComment?: () => void
  onClose: () => void
}

/**
 * Right-click menu on a symbol. The keyboard and modifier gestures are faster
 * once you know them; this is how you find out they exist.
 */
export function SymbolMenu({ at, onDefinition, onReferences, onComment, onClose }: Props) {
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

  // Keep the menu on screen when the click lands near an edge. Measured before
  // paint, because a long symbol or file name makes it wider than any constant.
  const [pos, setPos] = useState({ left: at.x, top: at.y })
  useLayoutEffect(() => {
    const r = ref.current?.getBoundingClientRect()
    if (!r) return
    setPos({
      left: Math.max(8, Math.min(at.x, window.innerWidth - r.width - 8)),
      top: Math.max(8, Math.min(at.y, window.innerHeight - r.height - 8)),
    })
  }, [at.x, at.y])

  return (
    <div className="symbol-menu" style={pos} ref={ref}>
      <div className="symbol-menu-title mono">{at.symbol}</div>
      <button className="menu-item" onClick={onDefinition}>
        <span className="menu-icon">
          <Icon.reference size={15} aria-hidden="true" />
        </span>
        <span className="menu-text">
          <span className="menu-title">Go to definition</span>
        </span>
        <span className="menu-keys">
          <kbd>⌘</kbd>click
        </span>
      </button>
      <button className="menu-item" onClick={onReferences}>
        <span className="menu-icon">
          <Icon.search size={15} aria-hidden="true" />
        </span>
        <span className="menu-text">
          <span className="menu-title">Find references</span>
        </span>
        <span className="menu-keys">
          <kbd>⌥</kbd>click
        </span>
      </button>
      <div className="menu-sep" role="separator" />
      {onComment && (
        <button className="menu-item" onClick={onComment}>
          <span className="menu-icon">
            <Icon.comment size={15} aria-hidden="true" />
          </span>
          <span className="menu-text">
            <span className="menu-title">Comment on this line</span>
          </span>
          <span className="menu-keys">
            <kbd>c</kbd>
          </span>
        </button>
      )}
      <button
        className="menu-item"
        onClick={() => {
          navigator.clipboard.writeText(`${at.path}:${at.line}`)
          onClose()
        }}
      >
        <span className="menu-icon">
          <Icon.copy size={15} aria-hidden="true" />
        </span>
        <span className="menu-text">
          <span className="menu-title">
            Copy{' '}
            <span className="mono">
              {at.path.split('/').pop()}:{at.line}
            </span>
          </span>
        </span>
      </button>
    </div>
  )
}
