import type { FileDiffMetadata } from '@pierre/diffs'

/**
 * One version of one file: the path, plus the blob ids of both sides of its
 * diff. Two things key on it — the cache of rebuilt whole-file diffs, and
 * viewed progress — and both mean the same thing by it: this exact file, as
 * this exact diff shows it.
 */
export const fileKey = (f: FileDiffMetadata) => `${f.name}:${f.prevObjectId ?? ''}:${f.newObjectId ?? ''}`

/**
 * The file a stored viewed entry stands for. Entries are `fileKey` strings; one
 * with no ids appended was written before versions were recorded.
 * ponytail: a path ending in `:hex:hex` loses its tail here. No such path has
 * turned up, and being wrong costs one file asking to be read again.
 */
export const viewedPath = (entry: string) => entry.replace(/:[0-9a-f]*:[0-9a-f]*$/, '')

/**
 * Split the files on screen into the ones already read and the ones read at
 * some earlier version. Because an entry carries the version, editing a file
 * you had ticked off takes the tick away again — the way GitLab unticks a file
 * that changed under a review, so it comes back round for another look.
 *
 * Unticked and never-opened look identical on a checkbox, and they are not the
 * same thing to be told, which is what the second set is for.
 */
export function splitViewed(stored: string[], files: FileDiffMetadata[]) {
  const keys = new Set(stored)
  const paths = new Set(stored.map(viewedPath))
  const viewed = new Set<string>()
  const changed = new Set<string>()
  for (const f of files) {
    // A bare path predates version tracking. Honour it as viewed: unticking a
    // review already in progress to announce a feature is a poor trade.
    if (keys.has(fileKey(f)) || keys.has(f.name)) viewed.add(f.name)
    else if (paths.has(f.name)) changed.add(f.name)
  }
  return { viewed, changed }
}

/**
 * Entries after ticking or unticking one file. Every version that file was
 * ticked at goes, so it keeps at most one entry and re-reading a changed file
 * replaces the stale one rather than stacking beside it. Entries for files this
 * view no longer shows go too: nothing can ever match them again, and they
 * would otherwise pile up for as long as the review lasts.
 */
export function nextViewed(stored: string[], files: FileDiffMetadata[], path: string, on: boolean): string[] {
  const file = files.find((f) => f.name === path)
  if (!file) return stored
  const live = new Set(files.map((f) => f.name))
  const kept = stored.filter((e) => viewedPath(e) !== path && live.has(viewedPath(e)))
  return on ? [...kept, fileKey(file)] : kept
}

/**
 * Entries written before versions were recorded, pinned to the versions now on
 * screen. Without this a review already in progress would keep its ticks for
 * good, there being no version on them for a later edit to differ from.
 */
export function upgradeViewed(stored: string[], files: FileDiffMetadata[]): string[] {
  return stored.map((e) => {
    const f = viewedPath(e) === e ? files.find((x) => x.name === e) : null
    return f ? fileKey(f) : e
  })
}
