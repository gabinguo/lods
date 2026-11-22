import { useEffect, useRef } from 'react'

// follow the reading position: the current file is the one under the top edge,
// but a file just jumped to stays current while it fills the top half, so a
// hunk or comment centred near a file's start does not hand `v` the file above
export function useFollowScroll(active: string | null, setActive: (path: string) => void, loadingDiff: boolean, fileCount: number) {
  const activeRef = useRef(active)
  activeRef.current = active
  useEffect(() => {
    const scroller = document.querySelector<HTMLElement>('.main .scroll')
    if (!scroller) return
    let frame = 0
    const track = () => {
      frame = 0
      const box = scroller.getBoundingClientRect()
      const cards = scroller.querySelectorAll<HTMLElement>('.file[id^="file-"]')
      let top: string | null = null
      for (const card of cards) {
        const r = card.getBoundingClientRect()
        const path = card.id.slice(5)
        if (path === activeRef.current && r.bottom > box.top && r.top < box.top + box.height / 2) return
        if (top === null && r.top <= box.top + 1 && r.bottom > box.top) top = path
      }
      if (top !== null && top !== activeRef.current) setActive(top)
    }
    const onScroll = () => { if (!frame) frame = requestAnimationFrame(track) }
    scroller.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      scroller.removeEventListener('scroll', onScroll)
      cancelAnimationFrame(frame)
    }
  }, [loadingDiff, fileCount, setActive])
}
