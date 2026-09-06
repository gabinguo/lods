import { join } from 'node:path'
import { Hono } from 'hono'
import { serve } from '@hono/node-server'
import { serveStatic } from '@hono/node-server/serve-static'
import { branch, commitDiff, gitDir, listCommits, rangeDiff, repoName } from './git.js'
import { CommentStore, toMarkdown } from './store.js'
import type { Comment } from './types.js'

export function createApp(opts: { clientDir: string; base: string | null }) {
  const app = new Hono()
  const store = new CommentStore(join(gitDir(), 'review-lods', 'comments.json'))

  app.get('/api/meta', (c) =>
    c.json({ repoName: repoName(), branch: branch(), base: opts.base, commits: opts.base ? listCommits(opts.base) : [] }),
  )

  app.get('/api/diff', (c) => {
    const commit = c.req.query('commit')
    const patch = commit && commit !== 'all' ? commitDiff(commit) : rangeDiff(opts.base)
    return c.json({ patch })
  })

  app.get('/api/comments', (c) => c.json(store.all()))

  app.post('/api/comments', async (c) => {
    const b = await c.req.json<Partial<Comment>>()
    if (!b.filePath || !b.side || !b.lineNumber || !b.body) return c.json({ error: 'filePath, side, lineNumber, body required' }, 400)
    const comment: Comment = {
      id: crypto.randomUUID(),
      commit: b.commit ?? 'all',
      filePath: b.filePath,
      side: b.side,
      lineNumber: b.lineNumber,
      lineContent: b.lineContent ?? '',
      body: b.body,
      status: 'open',
      createdAt: Date.now(),
      replies: [],
    }
    return c.json(store.add(comment), 201)
  })

  app.patch('/api/comments/:id', async (c) => {
    const { body, status } = await c.req.json<{ body?: string; status?: Comment['status'] }>()
    const updated = store.update(c.req.param('id'), { body, status })
    return updated ? c.json(updated) : c.json({ error: 'not found' }, 404)
  })

  app.post('/api/comments/:id/replies', async (c) => {
    const { body, author = 'agent' } = await c.req.json<{ body: string; author?: string }>()
    if (!body) return c.json({ error: 'body required' }, 400)
    const updated = store.reply(c.req.param('id'), { id: crypto.randomUUID(), author, body, createdAt: Date.now() })
    return updated ? c.json(updated) : c.json({ error: 'not found' }, 404)
  })

  app.delete('/api/comments/:id', (c) => (store.remove(c.req.param('id')) ? c.json({ ok: true }) : c.json({ error: 'not found' }, 404)))

  app.get('/api/export.md', (c) => c.text(toMarkdown(store.all())))

  app.use('/*', serveStatic({ root: opts.clientDir }))
  app.get('*', serveStatic({ root: opts.clientDir, path: 'index.html' }))
  return app
}

export function startServer(opts: { port: number; host: string; clientDir: string; base: string | null }) {
  const app = createApp(opts)
  return new Promise<number>((resolve) => {
    serve({ fetch: app.fetch, port: opts.port, hostname: opts.host }, (info) => resolve(info.port))
  })
}
