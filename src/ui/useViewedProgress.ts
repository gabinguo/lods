import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { FileDiffMetadata } from '@pierre/diffs'
import type { Meta } from '../types'
import { mergeHunks, mergeViewed, viewedPath } from '../progress'
import { api, unchanged } from './api'
import { saveFailed } from './saveFailed'
import { Unsaved } from './unsaved'
import { carryViewed, fileKey, hunkSpans, splitViewed, upgradeViewed, viewedHunks } from './viewed'

const NO_FILES: Record<string, string[]> = {}
const NO_COMMITS: string[] = []

/**
 * Which files of the current view have been read. `allFiles` is everything the
 * patch holds, `scoped` what the scope leaves, `files` what the filter does too;
 * `scopeKey` names a narrowed scope and is empty for none.
 * `onTick` hears of every tick made or taken away here, with what undoes it.
 */
export function useViewedProgress(meta: Meta | null, commit: string, allFiles: FileDiffMetadata[], files: FileDiffMetadata[], scoped: FileDiffMetadata[], scopeKey: string, onTick?: (undo: () => void) => void) {
  const [viewedAll, setViewedAll] = useState<Record<string, string[]>>({})
  // which file to open on depends on what is already read, so the page waits for this answer
  const [loaded, setLoaded] = useState(false)
  // Hunks ticked one at a time, per view and then per file. A long file is
  // read in sittings, and a tick on the file alone cannot say how far you got.
  const [hunksAll, setHunksAll] = useState<Record<string, Record<string, string[]>>>({})

  // The server holds the ticks, and another tab writes them too: only the files
  // touched here are sent, and what comes back is every tab's.
  const fileTicks = useRef(new Unsaved<string | null>()).current
  const hunkTicks = useRef(new Unsaved<string[]>()).current
  // how many files have a tick the server refused or never heard of; 0 while saves go through
  const [unsaved, setUnsaved] = useState(0)
  const failing = useRef(false)
  const askFiles = useCallback((ask: Promise<Record<string, string[]>>, saved?: () => void) => {
    const newest = fileTicks.ask()
    return ask.then((all) => {
      saved?.()
      if (newest()) setViewedAll(unchanged(fileTicks.over(all, (s = [], f) => mergeViewed(s, f))))
    })
  }, [])
  const askHunks = useCallback((ask: Promise<Record<string, Record<string, string[]>>>, saved?: () => void) => {
    const newest = hunkTicks.ask()
    return ask.then((all) => {
      saved?.()
      if (newest()) setHunksAll(unchanged(hunkTicks.over(all, (s = {}, f) => mergeHunks(s, f))))
    })
  }, [])

  const save = useCallback(async () => {
    const done = await Promise.allSettled([
      ...fileTicks.batches().map((b) => askFiles(api.setViewed(b.view, b.files), b.saved)),
      ...hunkTicks.batches().map((b) => askHunks(api.setViewedHunks(b.view, b.files), b.saved)),
    ])
    const left = new Set([...fileTicks.paths(), ...hunkTicks.paths()]).size
    if (done.some((r) => r.status === 'rejected')) {
      // said once: the bar under the page goes on saying it
      if (!failing.current) saveFailed('what you viewed')()
      failing.current = true
      setUnsaved(left)
    } else if (!left) {
      failing.current = false
      setUnsaved(0)
    }
  }, [askFiles, askHunks])
  useEffect(() => {
    if (!unsaved) return
    const t = setInterval(save, 3000)
    return () => clearInterval(t)
  }, [unsaved > 0, save])

  // read again on coming back to this tab, for what was ticked in another
  useEffect(() => {
    const load = () => {
      askHunks(api.viewedHunks()).catch(() => {})
      return askFiles(api.viewed()).catch(() => {})
    }
    load().finally(() => setLoaded(true))
    const onShow = () => void (!document.hidden && load())
    document.addEventListener('visibilitychange', onShow)
    return () => document.removeEventListener('visibilitychange', onShow)
  }, [askFiles, askHunks])

  // Progress is remembered per view and kept on the server, so closing the
  // browser or the server does not lose a long review. The key carries the
  // branch and base too: the same file in another branch's review is a
  // different file, and must not show up as already viewed.
  const review = `${meta?.branch ?? ''}@${meta?.base ?? 'HEAD'}/`
  const viewKey = review + commit

  // Viewed progress records the file *version* that was read, so a file edited
  // after you ticked it off comes back unticked — and says so. See viewed.ts.
  const { viewed, changed: changedSinceViewed } = useMemo(
    () => splitViewed(viewedAll[viewKey] ?? [], allFiles),
    [viewedAll, viewKey, allFiles],
  )

  // Commits read to the end, kept beside the views: only a commit's own diff
  // says how many files it has, and the menu lists commits it has no diff of.
  // One read in part, through a narrowed scope, is done with in that scope alone.
  const readKey = `${review}commits-read`
  const scopedKey = readKey + scopeKey
  const readList = viewedAll[readKey] ?? NO_COMMITS
  const scopedList = viewedAll[scopedKey] ?? NO_COMMITS
  const commitsRead = useMemo(() => new Set([...readList, ...scopedList]), [readList, scopedList])

  // the review these ticks are for goes in with them: undone later, another view may be open
  const put = useCallback(
    (ticks: Record<string, Record<string, string | null>>, view: string, hunks: Record<string, string[]>) => {
      for (const [view, f] of Object.entries(ticks)) {
        fileTicks.add(view, f)
        setViewedAll((prev) => ({ ...prev, [view]: mergeViewed(prev[view] ?? [], f) }))
      }
      hunkTicks.add(view, hunks)
      setHunksAll((prev) => ({ ...prev, [view]: mergeHunks(prev[view] ?? {}, hunks) }))
      save()
    },
    [save],
  )

  // what a tick made in a commit or a round changed in the whole range: only that is taken back with it
  const carried = useRef(new Map<string, { was: string | null; entry: string }>()).current

  /** Tick or untick files with their hunks. A path not in `files` keeps the tick it has. */
  const write = useCallback(
    (files: Record<string, string | null>, hunks: Record<string, string[]>, quiet = false) => {
      const ticks: Record<string, Record<string, string | null>> = { [viewKey]: files }
      const was = (view: string, path: string) => viewedAll[view]?.find((e) => e === path || viewedPath(e) === path) ?? null
      if (commit !== 'all') {
        const all = `${review}all`
        for (const path of Object.keys(files)) {
          const at = `${viewKey}\n${path}`
          const file = allFiles.find((f) => f.name === path)
          const now = was(all, path)
          const step = carried.get(at)
          const entry = files[path] !== null ? file && carryViewed(viewedAll[all] ?? [], file) : step && step.entry === now ? step.was : undefined
          if (entry === undefined) continue
          if (entry && files[path] !== null) carried.set(at, { was: now, entry })
          ticks[all] = { ...ticks[all], [path]: entry }
        }
      }
      if (meta?.commits.some((c) => c.sha === commit)) {
        const now = splitViewed(mergeViewed(viewedAll[viewKey] ?? [], files), allFiles).viewed
        for (const [key, list] of [[readKey, allFiles], [scopedKey, scoped]] as const) {
          const read = list.every((f) => now.has(f.name))
          if (read !== !!viewedAll[key]?.includes(commit)) ticks[key] = { [commit]: read ? commit : null }
        }
      }
      const before = Object.fromEntries(Object.entries(ticks).map(([view, f]) => [view, Object.fromEntries(Object.keys(f).map((p) => [p, was(view, p)]))]))
      const hunksBefore = Object.fromEntries(Object.keys(hunks).map((p) => [p, hunksAll[viewKey]?.[p] ?? []]))
      put(ticks, viewKey, hunks)
      if (!quiet) onTick?.(() => put(before, viewKey, hunksBefore))
    },
    [viewKey, readKey, scopedKey, carried, review, meta, commit, scoped, viewedAll, hunksAll, allFiles, put, onTick],
  )

  const hunks = hunksAll[viewKey] ?? NO_FILES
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
  // Taking a file's tick away gives back the hunks that were ticked before it.
  const partly = useRef(new Map<string, string[]>()).current
  const toggleViewed = useCallback(
    (path: string) => {
      const on = !viewed.has(path)
      const file = allFiles.find((f) => f.name === path)
      if (!file) return
      const own = keysOf(path)
      const at = `${viewKey}\n${path}`
      if (on) partly.set(at, hunks[path] ?? [])
      const before = partly.get(at) ?? []
      // every hunk ticked is a file viewed: there is nothing to go back to
      write({ [path]: on ? fileKey(file) : null }, { [path]: on ? own : own.every((k) => before.includes(k)) ? [] : before })
    },
    [allFiles, viewed, hunks, viewKey, write, keysOf],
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
      const all = ticked.size === spans.length
      // ticked to the end one by one: untick then starts the file again
      if (all) partly.delete(`${viewKey}\n${path}`)
      // rebuilt from the hunks on screen, so keys of hunks since edited away are dropped
      write(all !== viewed.has(path) ? { [path]: all ? fileKey(file) : null } : {}, { [path]: spans.map((s) => s.key).filter((k) => ticked.has(k)) })
      return all
    },
    [allFiles, hunks, viewed, viewKey, write],
  )

  // Progress written before versions were recorded, pinned once to the files
  // now on screen, so a review already in progress starts noticing edits
  // instead of staying ticked for good.
  useEffect(() => {
    const stored = viewedAll[viewKey]
    if (!stored?.length || !allFiles.length) return
    const upgraded = upgradeViewed(stored, allFiles).filter((e) => !stored.includes(e))
    if (upgraded.length) write(Object.fromEntries(upgraded.map((e) => [viewedPath(e), e])), {}, true)
  }, [viewedAll, viewKey, allFiles, write])

  // Everything on screen at once, for the part of a review you trust on sight
  // (generated clients, renamed fixtures) once the scope has narrowed to it.
  const markShownViewed = useCallback(() => {
    const todo = files.filter((f) => !viewed.has(f.name))
    write(Object.fromEntries(todo.map((f) => [f.name, fileKey(f)])), Object.fromEntries(todo.map((f) => [f.name, hunkSpans(f).map((s) => s.key)])))
  }, [files, viewed, write])

  // the way to read them all again: their hunks start unread too, and a file read in part keeps its place
  const unviewShown = useCallback(() => {
    const done = files.filter((f) => viewed.has(f.name))
    write(Object.fromEntries(done.map((f) => [f.name, null])), Object.fromEntries(done.map((f) => [f.name, []])))
  }, [files, viewed, write])

  return { loaded, unsaved, viewed, commitsRead, changedSinceViewed, toggleViewed, markShownViewed, unviewShown, hunks, toggleHunk }
}
