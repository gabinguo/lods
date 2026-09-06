import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import type { Comment, Patchset } from './types.js'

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

/**
 * Markdown export, grouped by file — paste into a PR, or hand to a coding agent.
 * Drafts are yours alone and never exported.
 */
export function toMarkdown(all: Comment[]): string {
  const comments = all.filter((c) => c.status !== 'draft')
  if (!comments.length) return '# Review comments\n\n_No submitted comments._\n'
  const byFile = new Map<string, Comment[]>()
  for (const c of comments) byFile.set(c.filePath, [...(byFile.get(c.filePath) ?? []), c])
  const out: string[] = ['# Review comments', '']
  for (const [file, list] of byFile) {
    out.push(`## ${file}`, '')
    for (const c of list.sort((a, b) => a.lineNumber - b.lineNumber)) {
      const sign = c.side === 'additions' ? '+' : '-'
      const where = c.startLine ? `L${c.startLine}-L${c.lineNumber}` : `L${c.lineNumber}`
      const code = c.lineContent.split('\n').map((l) => `${sign} ${l}`).join('\n')
      out.push(`### ${where} (${c.status})`, '```', code, '```', c.body)
      for (const r of c.replies) out.push(`> **${r.author}:** ${r.body}`)
      out.push('')
    }
  }
  return out.join('\n')
}

/**
 * Review rounds. Each `mark reviewed` appends one, so a reviewer can ask
 * "what changed since round 2" the way Gerrit compares patchsets.
 */
export class PatchsetStore {
  private list: Patchset[]

  constructor(private file: string) {
    this.list = existsSync(this.file) ? migrate(JSON.parse(readFileSync(this.file, 'utf-8'))) : []
  }

  all = () => this.list

  latest(): Patchset | null {
    return this.list.at(-1) ?? null
  }

  get(n: number): Patchset | null {
    return this.list.find((p) => p.n === n) ?? null
  }

  add(tree: string, label?: string): Patchset {
    const ps: Patchset = { n: (this.list.at(-1)?.n ?? 0) + 1, tree, at: Date.now(), label }
    this.list.push(ps)
    mkdirSync(dirname(this.file), { recursive: true })
    writeFileSync(this.file, JSON.stringify(this.list, null, 2))
    return ps
  }
}

/** Accept the old single-snapshot file so an in-progress review isn't lost. */
function migrate(data: unknown): Patchset[] {
  if (Array.isArray(data)) return data as Patchset[]
  const one = data as { tree?: string; at?: number }
  return one?.tree ? [{ n: 1, tree: one.tree, at: one.at ?? Date.now() }] : []
}
