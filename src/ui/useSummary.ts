import { useCallback, useEffect, useRef, useState } from 'react'

/**
 * A few words on the review as a whole, for the agent. Kept per branch until it
 * has been handed over and a round is marked: it was about that round, and must
 * not steer the next one unseen. One that was never copied is never dropped.
 */
export function useSummary(key: string | null) {
  const [summary, setState] = useState('')
  const copied = useRef('')
  useEffect(() => {
    copied.current = ''
    try {
      setState((key && localStorage.getItem(key)) || '')
    } catch {
      setState('')
    }
  }, [key])
  const setSummary = useCallback((v: string) => {
    setState(v)
    if (!key) return
    try {
      if (v.trim()) localStorage.setItem(key, v)
      else localStorage.removeItem(key)
    } catch {
      // storage blocked: the summary still copies, it only stops outliving the tab
    }
  }, [key])
  const latest = useRef(summary)
  latest.current = summary
  const summaryCopied = useCallback((text: string) => void (copied.current = text), [])
  const roundMarked = useCallback(() => {
    if (latest.current && latest.current === copied.current) setSummary('')
  }, [setSummary])
  return { summary, setSummary, summaryCopied, roundMarked }
}
