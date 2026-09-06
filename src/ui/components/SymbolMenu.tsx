import { useEffect, useRef } from 'react'
import type { MenuAt } from '../useSymbols'

interface Props {
  at: MenuAt
  onDefinition: () => void
  onReferences: () => void
  onClose: () => void
}

/**
 * Right-click menu on a symbol. The keyboard and modifier gestures are faster
 * once you know them; this is how you find out they exist.
 */
export function SymbolMenu({ at, onDefinition, onReferences, onClose }: Props) {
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

  // Keep the menu on screen when the click lands near an edge.
  const x = Math.min(at.x, window.innerWidth - 230)
  const y = Math.min(at.y, window.innerHeight - 130)

  return (
    <div className="symbol-menu" style={{ left: x, top: y }} ref={ref}>
      <div className="symbol-menu-title mono">{at.symbol}</div>
      <button onClick={onDefinition}>Go to definition<kbd>⌘ click</kbd></button>
      <button onClick={onReferences}>Find references<kbd>⌥ click</kbd></button>
      <button
        onClick={() => {
          navigator.clipboard.writeText(`${at.path}:${at.line}`)
          onClose()
        }}
      >
        Copy {at.path.split('/').pop()}:{at.line}
      </button>
    </div>
  )
}
