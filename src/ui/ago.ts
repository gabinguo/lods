/** How long ago, in the shortest form that still says it: "just now", "12m
 *  ago", "3h ago", "2d ago". One copy, because a review shows this next to
 *  rounds, comments and replies and they must not disagree. */
export const ago = (t: number) => {
  const m = Math.round((Date.now() - t) / 60000)
  return m < 1 ? 'just now' : m < 60 ? `${m}m ago` : m < 1440 ? `${Math.floor(m / 60)}h ago` : `${Math.floor(m / 1440)}d ago`
}
