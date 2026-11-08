import type { FileDiffMetadata } from '@pierre/diffs'

/**
 * Lines added and removed in one file, counted the way the diff renderer's own
 * header counts them: `additionLines` is the `+` lines alone, where
 * `additionCount` is the whole hunk, context and all — which reports a one-line
 * edit as a nine-line one. One reader, so the header, the file list and the
 * status bar can never quote three different sizes for the same change.
 */
export function diffStat(file: FileDiffMetadata): { add: number; del: number } {
  return file.hunks.reduce((a, h) => ({ add: a.add + h.additionLines, del: a.del + h.deletionLines }), { add: 0, del: 0 })
}

export function totalStat(files: FileDiffMetadata[]): { add: number; del: number } {
  return files.reduce((a, f) => {
    const s = diffStat(f)
    return { add: a.add + s.add, del: a.del + s.del }
  }, { add: 0, del: 0 })
}
