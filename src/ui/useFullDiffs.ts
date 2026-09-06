import { useEffect, useState } from 'react'
import { hydratePartialDiff, type FileDiffMetadata } from '@pierre/diffs'
import { api } from './api'

export const fileKey = (f: FileDiffMetadata) => `${f.name}:${f.prevObjectId ?? ''}:${f.newObjectId ?? ''}`

/**
 * A patch only carries the changed hunks, so there is nothing above or below to
 * expand into — you can see the change but not the code around it. Fetch both
 * versions of each file and rebuild a whole-file diff, which is what makes the
 * "N unmodified lines" separators expandable.
 */
export function useFullDiffs(patch: string, files: FileDiffMetadata[], commit: string) {
  const [full, setFull] = useState<Map<string, FileDiffMetadata>>(new Map())

  useEffect(() => {
    setFull(new Map())
    if (!files.length) return
    let alive = true

    const load = async () => {
      const next = new Map<string, FileDiffMetadata>()
      // Sequential on purpose: a big review would otherwise open a request per
      // file at once, and the reviewer only reads one file at a time anyway.
      for (const file of files) {
        if (!alive) return
        if (!file.isPartial || !file.prevObjectId || !file.newObjectId) continue
        try {
          const { old: oldText, new: newText } = await api.fileVersions(file.name, file.prevObjectId, file.newObjectId, commit)
          const hydrated = hydratePartialDiff('merge', file, {
            oldFile: { name: file.prevName ?? file.name, contents: oldText },
            newFile: { name: file.name, contents: newText },
          })
          next.set(fileKey(file), hydrated)
          if (alive) setFull(new Map(next))
        } catch {
          // A file we cannot rebuild simply stays hunk-only.
        }
      }
    }
    load()
    return () => {
      alive = false
    }
  }, [patch, commit])

  return full
}
