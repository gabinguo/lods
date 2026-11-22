import { useEffect, useState } from 'react'
import type { Blame } from '../types'
import { api } from './api'
import type { Cursor } from './hunkNav'

// blame of the focused line; a beat of delay so walking with n/p does not fire a git run per stop
export function useBlame(focus: Cursor | null, commit: string) {
  const [blame, setBlame] = useState<Blame | null>(null)
  useEffect(() => {
    setBlame(null)
    if (!focus) return
    let live = true
    const t = setTimeout(() => api.blame(focus.path, focus.line, focus.side, commit).then((b) => live && setBlame(b)).catch(() => {}), 120)
    return () => {
      live = false
      clearTimeout(t)
    }
  }, [focus, commit])
  return blame
}
