// Viewed progress is written file by file and merged into what is stored, by
// the server and by the page alike: a page that sent its whole list would wipe
// what another tab ticked since that list was read.

/**
 * The file a stored viewed entry stands for: `path:old blob:new blob`, or the
 * bare path in one written before versions were recorded.
 * shortcut: a path ending in `:hex:hex` loses its tail here. No such path has
 * turned up, and being wrong costs one file asking to be read again.
 */
export const viewedPath = (entry: string) => entry.replace(/:[0-9a-f]*:[0-9a-f]*$/, '')

/**
 * Entries after writing one per path, null taking the file's tick away. A file
 * keeps at most one entry, so reading a changed file replaces the stale one.
 * Files the diff no longer shows keep theirs: an edit undone brings them back.
 */
export function mergeViewed(stored: string[], files: Record<string, string | null>): string[] {
  const kept = stored.filter((e) => !Object.hasOwn(files, viewedPath(e)) && !Object.hasOwn(files, e))
  return [...kept, ...Object.values(files).filter((e) => e !== null)]
}

/** The same for hunk ticks, an empty list forgetting the file. */
export function mergeHunks(stored: Record<string, string[]>, files: Record<string, string[]>): Record<string, string[]> {
  return Object.fromEntries(Object.entries({ ...stored, ...files }).filter(([, keys]) => keys.length))
}
