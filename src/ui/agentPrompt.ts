import type { Placed } from './anchor'

/**
 * Comments as one Markdown prompt a coding agent can act on: where
 * (path:line), what code was meant, what the reviewer asked, and the replies
 * since. The caller picks which comments; copying everything leaves out resolved ones.
 * With the address of the server, it also says how to answer and resolve each one.
 */
export function agentPrompt(comments: Placed[], branch?: string, summary = '', server?: string): string {
  const todo = [...comments]
    .sort((a, b) => a.filePath.localeCompare(b.filePath) || a.lineNumber - b.lineNumber)
  const note = summary.trim()
  if (!todo.length && !note) return ''
  const items = todo.map((c, i) => {
    const where = c.lineNumber === 0 ? c.filePath : `${c.filePath}:${c.startLine ? `${c.startLine}-` : ''}${c.lineNumber}`
    // a comment on a deleted line points at the old file, not at what is on disk now
    const side = c.side === 'deletions' ? ' (removed line, old version)' : ''
    const gone = c.outdated ? ' (this code has changed since the comment)' : ''
    const on = /^[0-9a-f]{40,}$/.test(c.commit) ? ` on commit ${c.commit.slice(0, 7)}` : ''
    // a draft is not submitted yet, so it is not the agent's to answer or close
    const id = server && c.status !== 'draft' ? ` (comment ${c.id})` : ''
    const fence = c.lineContent.includes('```') ? '````' : '```'
    const code = c.lineContent.trim() ? `\n\n${fence}\n${c.lineContent}\n${fence}` : ''
    const replies = c.replies.map((r) => `\n\n> reply from ${r.author}: ${r.body.replace(/\n/g, '\n> ')}`).join('')
    return `## ${i + 1}. ${where}${side}${on}${gone}${id}${code}\n\n${c.body}${replies}`
  })
  if (!todo.length) return `Review summary${branch ? ` for branch \`${branch}\`` : ''}:\n\n${note}\n`
  return [
    `Review comments${branch ? ` on branch \`${branch}\`` : ''}. Address each one in the code.`,
    ...(note ? [`The reviewer's summary:\n\n${note}`] : []),
    'Line numbers refer to the reviewed version of each file; if the code has moved, find it by the quoted snippet.',
    'When a comment is a question rather than a change request, answer it instead of editing.',
    ...items,
    ...(server && todo.some((c) => c.status !== 'draft') ? [answering(server)] : []),
  ].join('\n\n') + '\n'
}

// the prompt may be pasted where this machine is out of reach, hence the "if"
const answering = (server: string) => `## When you are done

If lods answers at ${server}, tell the reviewer there. For each comment, reply with what you did, then resolve it, using the id in its heading:

\`\`\`bash
curl -s -X POST ${server}/api/comments/<id>/replies -H 'Content-Type: application/json' -d '{"body": "Renamed it.", "author": "agent"}'
curl -s -X PATCH ${server}/api/comments/<id> -H 'Content-Type: application/json' -d '{"status": "resolved"}'
\`\`\`

If you disagree, or need an answer from the reviewer, reply and leave the comment open.`
