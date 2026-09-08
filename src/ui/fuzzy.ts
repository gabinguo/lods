/** Subsequence match, the way an editor's quick-open behaves: "sbcm" finds
 *  "sidebar/Comment.tsx". Returns -1 when the letters are not all there, and
 *  otherwise how tight the run was, so exact prefixes sort first. */
export function score(text: string, q: string): number {
  if (!q) return 0
  const lower = text.toLowerCase()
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
