import { parsePatchFiles, type FileDiffMetadata } from '@pierre/diffs'
import { isLockfile } from './diffStat'

const dirOf = (path: string) => path.slice(0, Math.max(0, path.lastIndexOf('/')))

// git quotes a path holding a quote, a backslash or a control character, and
// the parser hands it on still escaped: a name with a backslash is always one of those
const ESCAPED: Record<string, string> = { n: '\n', t: '\t', r: '\r', a: '\x07', b: '\b', f: '\f', v: '\v' }
const unquote = (path: string) => path.replace(/\\([0-7]{3}|.)/g, (_, c: string) => (c.length === 3 ? String.fromCharCode(parseInt(c, 8)) : (ESCAPED[c] ?? c)))

/**
 * Git reports a file that became a link, and one untracked but still on disk,
 * as a delete and an add of the same path. A path is one row and one tick here,
 * so the two halves are read as one change of the whole file.
 */
function joined(a: FileDiffMetadata, b: FileDiffMetadata): FileDiffMetadata {
  const [old, now] = a.type === 'deleted' ? [a, b] : [b, a]
  const side = (sign: string, lines: string[]) => lines.map((l) => sign + (l.endsWith('\n') ? l : `${l}\n\\ No newline at end of file\n`)).join('')
  const count = (lines: string[]) => (lines.length ? `1,${lines.length}` : '0,0')
  const body =
    old.deletionLines.length + now.additionLines.length
      ? `--- a/x\n+++ b/x\n@@ -${count(old.deletionLines)} +${count(now.additionLines)} @@\n${side('-', old.deletionLines)}${side('+', now.additionLines)}`
      : ''
  const modes = old.mode !== now.mode ? `old mode ${old.mode}\nnew mode ${now.mode}\n` : ''
  const patch = `diff --git a/x b/x\n${modes}index ${old.prevObjectId}..${now.newObjectId}\n${body}`
  return { ...parsePatchFiles(patch)[0].files[0], name: now.name, prevName: undefined }
}

/** The files of a patch, one entry a path, in reading order. */
export function patchFiles(patch: string): FileDiffMetadata[] {
  if (!patch.trim()) return []
  const byName = new Map<string, FileDiffMetadata>()
  for (const f of parsePatchFiles(patch).flatMap((p) => p.files)) {
    if (f.name.includes('\\')) f.name = unquote(f.name)
    if (f.prevName?.includes('\\')) f.prevName = unquote(f.prevName)
    const twin = byName.get(f.name)
    byName.set(f.name, twin ? joined(twin, f) : f)
  }
  // folder by folder, a folder's own files before its subfolders, and lockfiles
  // after everything else: they are checked, not read, and a review should not open on one
  return [...byName.values()].sort((a, b) => Number(isLockfile(a.name)) - Number(isLockfile(b.name)) || dirOf(a.name).localeCompare(dirOf(b.name)) || a.name.localeCompare(b.name))
}
