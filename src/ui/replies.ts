import type { Comment } from '../types'

/** the reviewer posts as "you"; an agent or a script keeps the name it replied under */
export const isYou = (author: string) => author.trim().toLowerCase() === 'you'
export const who = (author: string) => (isYou(author) ? 'You' : author)

/** the last word on a thread, when it is not the reviewer's */
export function answer(c: Comment) {
  const last = c.replies.at(-1)
  return last && !isYou(last.author) ? last : undefined
}

/** answered and still open: an agent asked something back, or would not do it */
export const waitsForYou = (c: Comment) => c.status === 'open' && !!answer(c)

/** What others did to the comments since the page last showed them, in a sentence; null when nothing. */
export function news(before: Comment[], after: Comment[]): string | null {
  const known = new Map(before.map((c) => [c.id, c]))
  const names = new Set<string>()
  let replied = 0
  let resolved = 0
  for (const c of after) {
    const was = known.get(c.id)
    if (!was) continue
    const theirs = c.replies.filter((r) => !isYou(r.author) && !was.replies.some((x) => x.id === r.id))
    if (theirs.length) replied++
    for (const r of theirs) names.add(r.author)
    if (c.status === 'resolved' && was.status !== 'resolved') resolved++
  }
  const count = (n: number) => `${n} comment${n === 1 ? '' : 's'}`
  if (replied) return `${[...names].join(' and ')} replied on ${count(replied)}${resolved ? ` and ${resolved} ${resolved === 1 ? 'is' : 'are'} now resolved` : ''}`
  return resolved ? `${count(resolved)} resolved` : null
}
