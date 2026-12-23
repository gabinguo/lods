import { useEffect, useRef, type ReactNode } from 'react'

/**
 * A modal built on <dialog>, because the platform already does the hard parts:
 * showModal() traps focus, makes the page behind it inert, restores focus to
 * whatever opened it, and closes on Escape. Hand-rolling that is how overlays
 * end up tabbable behind their own scrim.
 */
export function Overlay({
  open,
  onClose,
  label,
  className = '',
  children,
}: {
  open: boolean
  onClose: () => void
  label: string
  className?: string
  children: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const close = useRef(onClose)
  close.current = onClose

  useEffect(() => {
    const d = ref.current
    if (!d) return
    if (open && !d.open) d.showModal()
    else if (!open && d.open) d.close()
  }, [open])

  // Escape is handled here, not left to the dialog's own cancel behaviour.
  // React delegates events from the document root and the dialog events do not
  // bubble, so an onCancel prop never fires; letting the browser close the
  // element on its own would leave our state saying it was still open, and the
  // next click on the trigger would do nothing. Taking the key directly keeps
  // `open` the single source of truth.
  useEffect(() => {
    const d = ref.current
    if (!d) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.preventDefault()
      // a comment box inside the dialog answers Escape itself (cancel, or ask
      // before throwing text away): the dialog must not close over it
      if ((e.target as Element | null)?.closest?.('.comment-box')) return
      e.stopPropagation()
      close.current()
    }
    d.addEventListener('keydown', onKey)
    return () => d.removeEventListener('keydown', onKey)
  }, [])

  return (
    <dialog
      ref={ref}
      className={`overlay ${className}`}
      aria-label={label}
      // The backdrop is painted by the dialog element itself, so a click that
      // lands on the element rather than on the panel landed outside it.
      onClick={(e) => {
        if (e.target === ref.current) onClose()
      }}
    >
      {open && children}
    </dialog>
  )
}
