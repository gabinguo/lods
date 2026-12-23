import { useEffect, useState } from 'react'
import { api } from './api'
import { saveFailed } from './saveFailed'

/**
 * Preferences as the server has them, read once before the first render. The
 * server is the copy that lasts: it takes a random free port by default, each
 * port is its own origin, and localStorage does not follow from one to the next.
 */
let saved: Record<string, unknown> = {}

/** Fetch the saved preferences. A failure leaves localStorage and the defaults in charge. */
export async function loadStored() {
  try {
    saved = await api.prefs()
  } catch {
    // a preference is never worth holding the review back for
  }
}

/** The preference as last saved, or the fallback. */
export function readStored<T>(key: string, fallback: T): T {
  if (key in saved) return saved[key] as T
  try {
    const raw = localStorage.getItem(key)
    if (raw === null) return fallback
    try {
      return JSON.parse(raw) as T
    } catch {
      // Settings written before this hook were stored as bare strings.
      // Read them, and the next write puts them back as JSON.
      return raw as unknown as T
    }
  } catch {
    return fallback
  }
}

/**
 * A preference that outlives the tab and the server. Every read and write is
 * guarded: in a private window localStorage exists but throws on access, and a
 * setting is never worth taking the review down for.
 */
export function useStored<T>(key: string, fallback: T) {
  const [value, setValue] = useState<T>(() => readStored(key, fallback))
  useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify(value))
    } catch {
      // Not being able to remember a preference is not worth a failed render.
    }
    // only a change is sent, so opening the page does not rewrite every preference
    if (JSON.stringify(saved[key]) === JSON.stringify(value)) return
    saved[key] = value
    api.setPrefs({ [key]: value }).catch(saveFailed('your preferences'))
  }, [key, value])
  return [value, setValue] as const
}
