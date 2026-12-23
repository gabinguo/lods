import { useEffect, useRef, useState } from 'react'
import { hydratePartialDiff, type FileDiffMetadata } from '@pierre/diffs'
import { api, type Versions } from './api'
import { fileKey } from './viewed'
import { matches } from './anchor'

const BATCH = 24
const LANES = 3

/**
 * Both sides of a batch of files. A server older than this page has no batch
 * endpoint: ask it one file at a time, as it expects.
 */
async function fetchVersions(batch: FileDiffMetadata[], commit: string): Promise<Versions[]> {
  const wants = batch.map((f) => ({ path: f.name, oldOid: f.prevObjectId!, newOid: f.newObjectId! }))
  try {
    return await api.fileVersionsMany(wants, commit)
  } catch {
    return Promise.all(wants.map((w) => api.fileVersions(w.path, w.oldOid, w.newOid, commit).catch(() => null)))
  }
}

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
      const todo: FileDiffMetadata[] = []
      for (const file of files) {
        // A zero oid is git's /dev/null side: an added or deleted file has only
        // one version, so there is no whole-file diff to rebuild. Asking anyway
        // costs a round trip per such file and throws inside hydratePartialDiff.
        if (!file.isPartial || !file.prevObjectId || !file.newObjectId) continue
        if (/^0+$/.test(file.prevObjectId) || /^0+$/.test(file.newObjectId)) continue
        // Keyed on the version, so this hit means the same file with the same
        // two sides: nothing to fetch, and nothing about its card to rebuild.
        const done = built.current.get(fileKey(file))
        if (done) next.set(fileKey(file), done)
        else todo.push(file)
      }
      // A batch of files per request, all blobs of a batch read by one git
      // process, a few batches in flight: one request per file, one after the
      // other, left a review of a hundred files hunk-only for seconds.
      const batches: FileDiffMetadata[][] = []
      for (let i = 0; i < todo.length; i += BATCH) batches.push(todo.slice(i, i + BATCH))
      let slice = performance.now()
      const hydrate = async (batch: FileDiffMetadata[]) => {
        const versions = await fetchVersions(batch, commit)
        for (let i = 0; i < batch.length; i++) {
          if (!alive) return
          const file = batch[i]
          const v = versions[i]
          // A file we cannot rebuild simply stays hunk-only.
          // Nor one edited again since the patch was made: its new side is read
          // off the disk, and rebuilt from another version every line would be off.
          // The next poll brings the patch that goes with it.
          if (!v || !matches(file, v)) continue
          try {
            // a copy: the hunk-only one may be on the page, and the renderer fails on rows that change under it
            next.set(fileKey(file), hydratePartialDiff('clone', file, {
              oldFile: { name: file.prevName ?? file.name, contents: v.old },
              newFile: { name: file.name, contents: v.new },
            }))
          } catch {
            // as above
          }
          // rebuilding is work on the page's one thread: give a frame back
          // every few milliseconds so scrolling and typing stay smooth meanwhile
          if (performance.now() - slice > 8) {
            await new Promise((r) => setTimeout(r))
            slice = performance.now()
          }
        }
      }
      const lanes = Array.from({ length: Math.min(LANES, batches.length) }, async () => {
        for (let b = batches.shift(); b && alive; b = batches.shift()) await hydrate(b)
      })
      await Promise.all(lanes)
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
