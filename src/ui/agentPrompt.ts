import type { Comment } from '../types'

/**
 * Every unresolved comment as one Markdown prompt a coding agent can act on:
 * where (path:line), what code was meant, what the reviewer asked, and the
 * replies since. Resolved comments are left out, they need no more work.
 */
export function agentPrompt(comments: Comment[], branch: string): string {
  const todo = comments
    .filter((c) => c.status !== 'resolved')
    .sort((a, b) => a.filePath.localeCompare(b.filePath) || a.lineNumber - b.lineNumber)
  if (!todo.length) return ''
  const items = todo.map((c, i) => {
    const where = c.lineNumber === 0 ? c.filePath : `${c.filePath}:${c.startLine ? `${c.startLine}-` : ''}${c.lineNumber}`
    // a comment on a deleted line points at the old file, not at what is on disk now
    const side = c.side === 'deletions' ? ' (removed line, old version)' : ''
    const fence = c.lineContent.includes('```') ? '````' : '```'
    const code = c.lineContent.trim() ? `\n\n${fence}\n${c.lineContent}\n${fence}` : ''
    const replies = c.replies.map((r) => `\n\n> reply from ${r.author}: ${r.body.replace(/\n/g, '\n> ')}`).join('')
    return `## ${i + 1}. ${where}${side}${code}\n\n${c.body}${replies}`
  })
  return [
    `Review comments on branch \`${branch}\`. Address each one in the code.`,
    'Line numbers refer to the reviewed version of each file; if the code has moved, find it by the quoted snippet.',
    'When a comment is a question rather than a change request, answer it instead of editing.',
    ...items,
  ].join('\n\n') + '\n'
}
