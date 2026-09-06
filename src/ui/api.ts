import type { Comment, Meta } from '../types'

const json = async <T>(r: Response): Promise<T> => {
  if (!r.ok) throw new Error(`${r.status} ${await r.text()}`)
  return r.json()
}
const send = (method: string, url: string, body?: unknown) =>
  fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined })

export const api = {
  meta: () => fetch('/api/meta').then(json<Meta>),
  diff: (commit: string) => fetch(`/api/diff?commit=${encodeURIComponent(commit)}`).then(json<{ patch: string }>),
  comments: () => fetch('/api/comments').then(json<Comment[]>),
  addComment: (c: Omit<Comment, 'id' | 'status' | 'createdAt' | 'replies'>) => send('POST', '/api/comments', c).then(json<Comment>),
  updateComment: (id: string, fields: { body?: string; status?: Comment['status'] }) =>
    send('PATCH', `/api/comments/${id}`, fields).then(json<Comment>),
  reply: (id: string, body: string) => send('POST', `/api/comments/${id}/replies`, { body, author: 'you' }).then(json<Comment>),
  deleteComment: (id: string) => send('DELETE', `/api/comments/${id}`).then(json<{ ok: true }>),
  exportMd: () => fetch('/api/export.md').then((r) => r.text()),
}
