import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import type { Comment } from './types.js'

/**
 * Comments persisted as a JSON file inside .git/ so they survive restarts
 * and never get committed.
 * ponytail: whole-file rewrite on every change; move to node:sqlite if reviews grow past a few thousand comments.
 */
export class CommentStore {
  private comments: Comment[]

  constructor(private file: string) {
    this.comments = existsSync(file) ? JSON.parse(readFileSync(file, 'utf-8')) : []
  }

  private save() {
    mkdirSync(dirname(this.file), { recursive: true })
    writeFileSync(this.file, JSON.stringify(this.comments, null, 2))
  }

  all = () => this.comments

  add(c: Comment) {
    this.comments.push(c)
    this.save()
    return c
  }

  update(id: string, fields: Partial<Pick<Comment, 'body' | 'status'>>) {
    const c = this.comments.find((x) => x.id === id)
    if (!c) return null
    Object.assign(c, Object.fromEntries(Object.entries(fields).filter(([, v]) => v !== undefined)))
    this.save()
    return c
  }

  reply(id: string, reply: Comment['replies'][number]) {
    const c = this.comments.find((x) => x.id === id)
    if (!c) return null
    c.replies.push(reply)
    this.save()
    return c
  }

  remove(id: string) {
    const i = this.comments.findIndex((x) => x.id === id)
    if (i === -1) return false
    this.comments.splice(i, 1)
    this.save()
    return true
  }
}

/** Markdown export, grouped by file — paste into a PR, or hand to a coding agent. */
export function toMarkdown(comments: Comment[]): string {
  const byFile = new Map<string, Comment[]>()
  for (const c of comments) byFile.set(c.filePath, [...(byFile.get(c.filePath) ?? []), c])
  const out: string[] = ['# Review comments', '']
  for (const [file, list] of byFile) {
    out.push(`## ${file}`, '')
    for (const c of list.sort((a, b) => a.lineNumber - b.lineNumber)) {
      const sign = c.side === 'additions' ? '+' : '-'
      out.push(`### L${c.lineNumber} (${c.status})`, '```', `${sign} ${c.lineContent}`, '```', c.body)
      for (const r of c.replies) out.push(`> **${r.author}:** ${r.body}`)
      out.push('')
    }
  }
  return out.join('\n')
}
