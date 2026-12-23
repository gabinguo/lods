/** stored lines keep their trailing newline */
export const bare = (l: string | undefined) => (l ?? '').replace(/\r?\n$/, '')

/** A line with the one above and the one below it: enough to know it again in another version of the file. */
export const around = (lines: (string | undefined)[], line: number) => [line - 2, line - 1, line].map((i) => bare(lines[i]))

/**
 * Where a line of one version of a file sits in another; null when that version
 * does not have it. Of several identical lines, the one whose neighbours match
 * too is meant, then the nearest.
 */
export function lineNow(lines: string[], line: number, was: string[]): number | null {
  let best: { line: number; same: number; off: number } | null = null
  lines.forEach((l, i) => {
    if (bare(l) !== was[1]) return
    const here = around(lines, i + 1)
    const same = Number(here[0] === was[0]) + Number(here[2] === was[2])
    const off = Math.abs(i + 1 - line)
    if (!best || same > best.same || (same === best.same && off < best.off)) best = { line: i + 1, same, off }
  })
  return (best as { line: number } | null)?.line ?? null
}
