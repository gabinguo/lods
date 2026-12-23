import { useEffect } from 'react'
import { catchScrollKey, inUse } from './pageFocus'

/** Single-key shortcuts, and those written ⌘key; ignored while typing in inputs. */
export function useKeys(map: Record<string, (e: KeyboardEvent) => unknown>) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement
      if (t.tagName === 'TEXTAREA' || t.tagName === 'INPUT' || t.tagName === 'SELECT' || t.isContentEditable) return
      // A modal owns the keyboard while it is open, Escape included: otherwise
      // closing a panel would also run the review's Escape and drop the
      // reference stack behind it.
      if (t.closest?.('dialog[open]')) return
      // so does an open menu or panel, wherever the focus is, except for the keys it offers itself
      const pop = document.querySelector('.dropdown, .symbol-menu')
      if (pop && ![...pop.querySelectorAll<HTMLElement>('[data-key]')].some((el) => el.dataset.key === e.key)) return
      const mod = e.metaKey || e.ctrlKey
      if (e.altKey || (mod && e.shiftKey)) return
      if (!mod) catchScrollKey(e)
      // the arrows belong to whatever list, tab or panel has the focus first
      if (e.key.startsWith('Arrow') && (e.defaultPrevented || inUse(t))) return
      const fn = map[mod ? `⌘${e.key}` : e.key]
      if (fn) {
        e.preventDefault()
        fn(e)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [map])
}
