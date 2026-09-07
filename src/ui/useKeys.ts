import { useEffect } from 'react'

/** Single-key shortcuts; ignored while typing in inputs. */
export function useKeys(map: Record<string, () => unknown>) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement
      if (t.tagName === 'TEXTAREA' || t.tagName === 'INPUT' || t.tagName === 'SELECT' || t.isContentEditable) return
      // A modal owns the keyboard while it is open, Escape included: otherwise
      // closing a panel would also run the review's Escape and drop the
      // reference stack behind it.
      if (t.closest?.('dialog[open]')) return
      if (e.metaKey || e.ctrlKey || e.altKey) return
      const fn = map[e.key]
      if (fn) {
        e.preventDefault()
        fn()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [map])
}
