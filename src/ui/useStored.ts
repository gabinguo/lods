import { useEffect, useState } from 'react'

/**
 * A preference that outlives the tab. Every read and write is guarded: in a
 * private window localStorage exists but throws on access, and a setting is
 * never worth taking the review down for.
 */
export function useStored<T>(key: string, fallback: T) {
  const [value, setValue] = useState<T>(() => {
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
  })
  useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify(value))
    } catch {
      // Not being able to remember a preference is not worth a failed render.
    }
  }, [key, value])
  return [value, setValue] as const
}
