import type { FileDiffMetadata } from '@pierre/diffs'
import { viewedPath } from '../progress'

/**
 * One version of one file: the path, plus the blob ids of both sides of its
 * diff. Two things key on it — the cache of rebuilt whole-file diffs, and
 * viewed progress — and both mean the same thing by it: this exact file, as
 * this exact diff shows it.
 */
export const fileKey = (f: FileDiffMetadata) => `${f.name}:${f.prevObjectId ?? ''}:${f.newObjectId ?? ''}`

/**
 * Names the version for the highlighter, which keeps a coloured file under this
 * key so that coming back to it costs nothing. Without both ids there is no
 * telling two versions apart, and nothing is kept.
 */
export const withCacheKey = (f: FileDiffMetadata) => {
  if (f.prevObjectId && f.newObjectId) f.cacheKey = fileKey(f)
  return f
}

/** git shortens a blob id to suit the repository, and an untracked file's is cut elsewhere: one id can come in two lengths */
const sameId = (a: string, b: string) => a === b || (a.length >= 7 && b.length >= 7 && (a.startsWith(b) || b.startsWith(a)))
const isZero = (id: string) => /^0+$/.test(id)
const idsOf = (entry: string) => entry.slice(viewedPath(entry).length + 1).split(':')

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
  const ids = new Map(stored.map((e) => [viewedPath(e), e === viewedPath(e) ? null : idsOf(e)]))
  const viewed = new Set<string>()
  const changed = new Set<string>()
  for (const f of files) {
    // A bare path predates version tracking. Honour it as viewed: unticking a
    // review already in progress to announce a feature is a poor trade.
    const at = ids.get(f.name)
    if (at === undefined) continue
    if (!at || (sameId(at[0], f.prevObjectId ?? '') && sameId(at[1], f.newObjectId ?? ''))) viewed.add(f.name)
    else changed.add(f.name)
  }
  return { viewed, changed }
}

/**
 * What ticking a file in one commit or since a round says about the whole
 * range: with the old side of this diff already read there, reading this diff
 * reads the rest, and a file that starts here has nothing else to read.
 * Returns the whole range's new entry, or undefined when it stays as it is.
 */
export function carryViewed(whole: string[], f: FileDiffMetadata): string | undefined {
  const { prevObjectId: prev, newObjectId: next } = f
  if (!prev || !next) return undefined
  const entry = whole.find((e) => viewedPath(e) === f.name)
  if (!entry) return isZero(prev) ? fileKey(f) : undefined
  if (entry === f.name) return undefined
  const [old, at] = idsOf(entry)
  return sameId(at, prev) ? `${f.name}:${old}:${next}` : undefined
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
