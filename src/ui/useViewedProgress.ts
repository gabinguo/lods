import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { FileDiffMetadata } from '@pierre/diffs'
import type { Meta } from '../types'
import { api } from './api'
import { saveFailed } from './saveFailed'
import { hunkSpans, nextViewed, splitViewed, upgradeViewed, viewedHunks } from './viewed'

const NO_FILES: Record<string, string[]> = {}

/**
 * Which files of the current view have been read. `allFiles` is everything the
 * patch holds, `files` what the scope and the filter leave on screen; `onDone`
 * hears once when the last of those is ticked, and must keep its identity.
 */
export function useViewedProgress(meta: Meta | null, commit: string, allFiles: FileDiffMetadata[], files: FileDiffMetadata[], onDone: (message: string) => void) {
  const [viewedAll, setViewedAll] = useState<Record<string, string[]>>({})
  useEffect(() => {
    api.viewed().then(setViewedAll).catch(() => {})
    api.viewedHunks().then(setHunksAll).catch(() => {})
  }, [])
  // Hunks ticked one at a time, per view and then per file. A long file is
  // read in sittings, and a tick on the file alone cannot say how far you got.
  const [hunksAll, setHunksAll] = useState<Record<string, Record<string, string[]>>>({})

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
      api.setViewed(viewKey, entries).catch(saveFailed('which files you viewed'))
    },
    [viewKey],
  )

  const hunks = hunksAll[viewKey] ?? NO_FILES
  const writeHunks = useCallback(
    (files: Record<string, string[]>) => {
      setHunksAll((prev) => {
        const view = { ...prev[viewKey], ...files }
        for (const path of Object.keys(files)) if (!files[path].length) delete view[path]
        return { ...prev, [viewKey]: view }
      })
      api.setViewedHunks(viewKey, files).catch(saveFailed('which hunks you viewed'))
    },
    [viewKey],
  )
  const keysOf = useCallback(
    (path: string) => {
      const file = allFiles.find((f) => f.name === path)
      return file ? hunkSpans(file).map((s) => s.key) : []
    },
    [allFiles],
  )

  // Ticking a file ticks its hunks with it, and stores them: when the file
  // changes later and loses its tick, the hunks that did not change keep theirs,
  // and only what is new asks to be read.
  const toggleViewed = useCallback(
    (path: string) => {
      const on = !viewed.has(path)
      writeViewed(nextViewed(viewedAll[viewKey] ?? [], allFiles, path, on))
      writeHunks({ [path]: on ? keysOf(path) : [] })
    },
    [viewKey, viewedAll, allFiles, viewed, writeViewed, writeHunks, keysOf],
  )

  /**
   * Tick or untick one hunk. The file's own tick follows: the last hunk ticked
   * marks the file viewed, and unticking a hunk of a viewed file takes the
   * file's tick away. Returns whether the file ended up viewed.
   */
  const toggleHunk = useCallback(
    (path: string, key: string): boolean => {
      const file = allFiles.find((f) => f.name === path)
      if (!file) return false
      const spans = hunkSpans(file)
      const ticked = viewedHunks(hunks[path] ?? [], spans, viewed.has(path))
      if (ticked.has(key)) ticked.delete(key)
      else ticked.add(key)
      // rebuilt from the hunks on screen, so keys of hunks since edited away are dropped
      writeHunks({ [path]: spans.map((s) => s.key).filter((k) => ticked.has(k)) })
      const all = ticked.size === spans.length
      if (all !== viewed.has(path)) writeViewed(nextViewed(viewedAll[viewKey] ?? [], allFiles, path, all))
      return all
    },
    [allFiles, hunks, viewed, viewedAll, viewKey, writeHunks, writeViewed],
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
    const ticked: Record<string, string[]> = {}
    for (const f of files) {
      if (viewed.has(f.name)) continue
      entries = nextViewed(entries, allFiles, f.name, true)
      ticked[f.name] = hunkSpans(f).map((s) => s.key)
    }
    writeViewed(entries)
    if (Object.keys(ticked).length) writeHunks(ticked)
  }, [viewedAll, viewKey, files, viewed, allFiles, writeViewed, writeHunks])

  return { viewed, changedSinceViewed, toggleViewed, markShownViewed, hunks, toggleHunk }
}
