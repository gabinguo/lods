import { useEffect, useRef, useState } from 'react'
import { hydratePartialDiff, type FileDiffMetadata } from '@pierre/diffs'
import { api } from './api'
import { fileKey } from './viewed'

/**
 * A patch only carries the changed hunks, so there is nothing above or below to
 * expand into — you can see the change but not the code around it. Fetch both
 * versions of each file and rebuild a whole-file diff, which is what makes the
 * "N unmodified lines" separators expandable.
 */
export function useFullDiffs(patch: string, files: FileDiffMetadata[], commit: string) {
  const [full, setFull] = useState<Map<string, FileDiffMetadata>>(new Map())
  // What has already been rebuilt, by file version. The patch is re-read while
  // the review is open — the worktree moves under it — and saving one file must
  // not send the whole review round again.
  const built = useRef(new Map<string, FileDiffMetadata>())

  useEffect(() => {
    if (!files.length) {
      built.current = new Map()
      return setFull(built.current)
    }
    let alive = true

    const load = async () => {
      const next = new Map<string, FileDiffMetadata>()
      // Sequential on purpose: a big review would otherwise open a request per
      // file at once, and the reviewer only reads one file at a time anyway.
      for (const file of files) {
        if (!alive) return
        // A zero oid is git's /dev/null side: an added or deleted file has only
        // one version, so there is no whole-file diff to rebuild. Asking anyway
        // costs a round trip per such file and throws inside hydratePartialDiff.
        if (!file.isPartial || !file.prevObjectId || !file.newObjectId) continue
        if (/^0+$/.test(file.prevObjectId) || /^0+$/.test(file.newObjectId)) continue
        // Keyed on the version, so this hit means the same file with the same
        // two sides: nothing to fetch, and nothing about its card to rebuild.
        const done = built.current.get(fileKey(file))
        if (done) {
          next.set(fileKey(file), done)
          continue
        }
        try {
          const { old: oldText, new: newText } = await api.fileVersions(file.name, file.prevObjectId, file.newObjectId, commit)
          const hydrated = hydratePartialDiff('merge', file, {
            oldFile: { name: file.prevName ?? file.name, contents: oldText },
            newFile: { name: file.name, contents: newText },
          })
          next.set(fileKey(file), hydrated)
        } catch {
          // A file we cannot rebuild simply stays hunk-only.
        }
      }
      // Publish once, at the end. A hydrated file replaces the partial one and
      // its card is keyed on that, so every publish rebuilds a card from
      // scratch: publishing per file marched a visible rebuild down the list,
      // one card every ~200ms, for as long as the fetching took.
      if (!alive) return
      built.current = next
      setFull(next)
    }
    load()
    return () => {
      alive = false
    }
  }, [patch, commit])

  return full
}
