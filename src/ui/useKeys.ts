import { useEffect } from 'react'

/** Single-key shortcuts; ignored while typing in inputs. */
export function useKeys(map: Record<string, () => unknown>) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement
      if (t.tagName === 'TEXTAREA' || t.tagName === 'INPUT' || t.isContentEditable) return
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
