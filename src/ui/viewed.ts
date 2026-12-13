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

export interface HunkSpan {
  /** what a tick is stored under: the hunk's changed lines, not where they sit */
  key: string
  /** the hunk's last row, where its tick is drawn */
  anchor: { side: 'additions' | 'deletions'; line: number }
  /** the last changed line, which is where reading the hunk ends */
  lastChange: { side: 'additions' | 'deletions'; line: number }
  /** inclusive line ranges on each side; an empty side has `to < from` */
  additions: { from: number; to: number }
  deletions: { from: number; to: number }
  /** the rows it takes up in the rendered diff, counted the way the renderer indexes them */
  rows: { from: number; count: number }
}

/** a short, stable digest: these keys only tell the hunks of one file apart */
function digest(text: string): string {
  let a = 0x811c9dc5
  let b = 0x01000193
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i)
    a = Math.imul(a ^ c, 0x01000193)
    b = Math.imul(b + c, 0x85ebca6b) ^ (b >>> 13)
  }
  return (a >>> 0).toString(16).padStart(8, '0') + (b >>> 0).toString(16).padStart(8, '0')
}

/**
 * The hunks of one file, each with the key its viewed tick is stored under.
 *
 * The key is a digest of the lines the hunk removes and adds, and nothing else:
 * not its line numbers, so an edit further up the file leaves the tick alone,
 * and not its context, so the hunk-only diff and the rebuilt whole-file one
 * agree. A hunk whose changed lines are edited gets a new key and comes back
 * unticked, which is the point. Two hunks making the identical change are told
 * apart by their order.
 */
export function hunkSpans(file: FileDiffMetadata): HunkSpan[] {
  const seen = new Map<string, number>()
  const strip = (l: string | undefined) => (l ?? '').replace(/\r?\n$/, '')
  return file.hunks.map((h) => {
    const parts: string[] = []
    let add = h.additionStart
    let del = h.deletionStart
    let lastChange: HunkSpan['lastChange'] = { side: 'additions', line: add }
    for (const c of h.hunkContent) {
      if (c.type === 'context') {
        add += c.lines
        del += c.lines
        continue
      }
      for (let i = 0; i < c.deletions; i++) parts.push('-' + strip(file.deletionLines[c.deletionLineIndex + i]))
      for (let i = 0; i < c.additions; i++) parts.push('+' + strip(file.additionLines[c.additionLineIndex + i]))
      add += c.additions
      del += c.deletions
      lastChange = c.additions > 0 ? { side: 'additions', line: add - 1 } : { side: 'deletions', line: del - 1 }
    }
    const hash = digest(parts.join('\n'))
    const nth = seen.get(hash) ?? 0
    seen.set(hash, nth + 1)
    return {
      key: nth ? `${hash}.${nth}` : hash,
      anchor: h.additionCount > 0
        ? { side: 'additions' as const, line: h.additionStart + h.additionCount - 1 }
        : { side: 'deletions' as const, line: h.deletionStart + h.deletionCount - 1 },
      lastChange,
      additions: { from: h.additionStart, to: h.additionStart + h.additionCount - 1 },
      deletions: { from: h.deletionStart, to: h.deletionStart + h.deletionCount - 1 },
      rows: { from: h.unifiedLineStart, count: h.unifiedLineCount },
    }
  })
}

/**
 * Which hunks of a file count as read. A file ticked as a whole has every hunk
 * read, whatever is stored: files ticked before hunks could be carry no hunk
 * entries, and a ticked file with unticked hunks would contradict itself.
 */
export function viewedHunks(stored: readonly string[], spans: HunkSpan[], fileViewed: boolean): Set<string> {
  if (fileViewed) return new Set(spans.map((s) => s.key))
  const keys = new Set(stored)
  return new Set(spans.filter((s) => keys.has(s.key)).map((s) => s.key))
}

/** The hunk a cursor line sits in, if any. */
export function hunkAt(spans: HunkSpan[], side: 'additions' | 'deletions', line: number): HunkSpan | undefined {
  return spans.find((s) => line >= s[side].from && line <= s[side].to)
}
