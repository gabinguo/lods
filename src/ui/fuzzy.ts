/** Subsequence match, the way an editor's quick-open behaves: "sbcm" finds
 *  "sidebar/Comment.tsx". Returns -1 when the letters are not all there, and
 *  otherwise how tight the run was, so exact prefixes sort first. */
export function score(text: string, q: string): number {
  if (!q) return 0
  const lower = text.toLowerCase()
  // the letters in one piece beat the same letters picked up along the way
  const whole = lower.indexOf(q.toLowerCase())
  if (whole >= 0) return whole * 0.1
  let at = -1
  let gaps = 0
  for (const ch of q.toLowerCase()) {
    const next = lower.indexOf(ch, at + 1)
    if (next === -1) return -1
    if (at >= 0) gaps += next - at - 1
    at = next
  }
  // A hit late in a long path is worth less than the same hit in the basename.
  return gaps + lower.indexOf(q[0].toLowerCase()) * 0.1
}

/** "src/api.ts:40" or "api.ts:40:7", as a terminal or a stack trace writes it. */
export function splitLine(q: string): { q: string; line?: number } {
  const m = /^(.+?):(\d*)(?::\d*)?$/.exec(q)
  return m ? { q: m[1], line: Number(m[2]) || undefined } : { q }
}

/**
 * Files for quick open, best first: the ones under review, then the rest of the
 * project. The rest leads only when it alone holds the typed text in one piece.
 */
export function quickOpen(review: string[], project: string[], q: string, cap = 40) {
  const typed = q.toLowerCase()
  const rank = (paths: string[]) => {
    let whole = false
    const hits = paths.flatMap((path) => {
      const slash = path.lastIndexOf('/')
      const byName = score(`${path.slice(slash + 1)} ${path.slice(0, Math.max(0, slash))}`, q)
      const byPath = score(path, q)
      // a path pasted with more in front of it: from the disk's root, or git's a/ and b/
      const within = typed.endsWith(`/${path.toLowerCase()}`)
      whole ||= within || path.toLowerCase().includes(typed)
      const s = within ? 0 : byName < 0 ? byPath : byPath < 0 ? byName : Math.min(byName, byPath)
      return s < 0 ? [] : [{ path, s }]
    })
    return { whole, paths: hits.sort((a, b) => a.s - b.s).slice(0, cap).map((h) => h.path) }
  }
  const mine = { group: 'In this review', ...rank(review) }
  const rest = { group: 'Rest of the project', ...rank(project) }
  return rest.whole && !mine.whole ? [rest, mine] : [mine, rest]
}
