import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { FileDiffMetadata } from '@pierre/diffs'
import type { Meta } from '../types'
import { api } from './api'
import { nextViewed, splitViewed, upgradeViewed } from './viewed'

/**
 * Which files of the current view have been read. `allFiles` is everything the
 * patch holds, `files` what the scope and the filter leave on screen; `onDone`
 * hears once when the last of those is ticked, and must keep its identity.
 */
export function useViewedProgress(meta: Meta | null, commit: string, allFiles: FileDiffMetadata[], files: FileDiffMetadata[], onDone: (message: string) => void) {
  const [viewedAll, setViewedAll] = useState<Record<string, string[]>>({})
  useEffect(() => {
    api.viewed().then(setViewedAll).catch(() => {})
  }, [])

  // Progress is remembered per view and kept on the server, so closing the
  // browser or the server does not lose a long review. The key carries the
  // branch and base too: the same file in another branch's review is a
  // different file, and must not show up as already viewed.
  const viewKey = `${meta?.branch ?? ''}@${meta?.base ?? 'HEAD'}/${commit}`

  // Viewed progress records the file *version* that was read, so a file edited
  // after you ticked it off comes back unticked — and says so. See viewed.ts.
  const { viewed, changed: changedSinceViewed } = useMemo(
    () => splitViewed(viewedAll[viewKey] ?? [], allFiles),
    [viewedAll, viewKey, allFiles],
  )

  const writeViewed = useCallback(
    (entries: string[]) => {
      setViewedAll((prev) => ({ ...prev, [viewKey]: entries }))
      api.setViewed(viewKey, entries).catch(() => {})
    },
    [viewKey],
  )

  const toggleViewed = useCallback(
    (path: string) => writeViewed(nextViewed(viewedAll[viewKey] ?? [], allFiles, path, !viewed.has(path))),
    [viewKey, viewedAll, allFiles, viewed, writeViewed],
  )

  // Progress written before versions were recorded, pinned once to the files
  // now on screen, so a review already in progress starts noticing edits
  // instead of staying ticked for good.
  useEffect(() => {
    const stored = viewedAll[viewKey]
    if (!stored?.length || !allFiles.length) return
    const upgraded = upgradeViewed(stored, allFiles)
    if (upgraded.every((e, i) => e === stored[i])) return
    writeViewed(upgraded)
  }, [viewedAll, viewKey, allFiles, writeViewed])

  // Finishing a review is the one moment worth saying out loud. The ref carries
  // the view it was last true for, so switching into a review that is already
  // finished — or reloading one — stays silent; only the file you just marked
  // that emptied the list gets the word.
  const finished = useRef('')
  useEffect(() => {
    const done = files.length > 0 && files.every((f) => viewed.has(f.name))
    if (done && finished.current === `${viewKey}:false`) onDone(`all ${files.length} files viewed`)
    finished.current = `${viewKey}:${done}`
  }, [files, viewed, viewKey, onDone])

  // Everything on screen at once, for the part of a review you trust on sight
  // (generated clients, renamed fixtures) once the scope has narrowed to it.
  const markShownViewed = useCallback(() => {
    let entries = viewedAll[viewKey] ?? []
    for (const f of files) if (!viewed.has(f.name)) entries = nextViewed(entries, allFiles, f.name, true)
    writeViewed(entries)
  }, [viewedAll, viewKey, files, viewed, allFiles, writeViewed])

  return { viewed, changedSinceViewed, toggleViewed, markShownViewed }
}
