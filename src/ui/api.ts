import type { Blame, Comment, Meta, Patchset } from '../types'
import type { Scope } from './scope'

const json = async <T>(r: Response): Promise<T> => {
  if (!r.ok) throw new Error(`${r.status} ${await r.text()}`)
  return r.json()
}
const send = (method: string, url: string, body?: unknown) =>
  fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined })

const q = (o: Record<string, string | number>) => new URLSearchParams(Object.entries(o).map(([k, v]) => [k, String(v)])).toString()

export const api = {
  meta: () => fetch('/api/meta').then(json<Meta>),
  diff: (commit: string) => fetch(`/api/diff?commit=${encodeURIComponent(commit)}`).then(json<{ patch: string }>),
  comments: () => fetch('/api/comments').then(json<Comment[]>),
  // `review` is the branch the server has checked out, not something a client
  // gets to choose; same for the fields below it.
  // posted straight away: a comment written in the UI is final, no draft round to submit
  addComment: (c: Omit<Comment, 'id' | 'review' | 'status' | 'createdAt' | 'replies' | 'startLine'> & { startLine?: number }) => send('POST', '/api/comments', { ...c, status: 'open' }).then(json<Comment>),
  updateComment: (id: string, fields: { body?: string; status?: Comment['status'] }) =>
    send('PATCH', `/api/comments/${id}`, fields).then(json<Comment>),
  reply: (id: string, body: string) => send('POST', `/api/comments/${id}/replies`, { body, author: 'you' }).then(json<Comment>),
  deleteComment: (id: string) => send('DELETE', `/api/comments/${id}`).then(json<{ ok: true }>),
  fileVersions: (path: string, oldOid: string, newOid: string, commit: string) =>
    fetch(`/api/file-versions?${q({ path, oldOid, newOid, commit })}`).then(json<{ old: string; new: string }>),
  scope: () => fetch('/api/scope').then(json<Scope>),
  setScope: (s: Scope) => send('PUT', '/api/scope', s).then(json<Scope>),
  viewed: () => fetch('/api/viewed').then(json<Record<string, string[]>>),
  setViewed: (view: string, files: string[]) => send('PUT', '/api/viewed', { view, files }).then(json<Record<string, string[]>>),
  viewedHunks: () => fetch('/api/viewed-hunks').then(json<Record<string, Record<string, string[]>>>),
  setViewedHunks: (view: string, files: Record<string, string[]>) =>
    send('PUT', '/api/viewed-hunks', { view, files }).then(json<Record<string, Record<string, string[]>>>),
  prefs: () => fetch('/api/prefs').then(json<Record<string, unknown>>),
  setPrefs: (p: Record<string, unknown>) => send('PUT', '/api/prefs', p).then(json<Record<string, unknown>>),
  setBase: (base: string | null) => send('PUT', '/api/base', { base }).then(json<{ base: string | null }>),
  markRound: () => send('POST', '/api/patchsets').then(json<Patchset>),
  blame: (path: string, line: number, side: string, commit: string) =>
    fetch(`/api/blame?${q({ path, line, side, commit })}`).then(json<Blame | null>),
  submitReview: () => send('POST', '/api/review/submit').then(json<{ published: number }>),
}

export interface Location { path: string; external: boolean; line: number; col: number; name?: string; kind?: string; declaration?: boolean; preview: string }
export interface Diagnostic { line: number; col: number; message: string; code: number; severity: 'error' | 'warning' }

export const lang = {
  definition: (path: string, line: number, col: number) => fetch(`/api/lang/definition?${q({ path, line, col })}`).then(json<Location[]>),
  references: (path: string, line: number, col: number) => fetch(`/api/lang/references?${q({ path, line, col })}`).then(json<Location[]>),
  hover: (path: string, line: number, col: number) => fetch(`/api/lang/hover?${q({ path, line, col })}`).then(json<{ text: string; docs: string } | null>),
  diagnostics: (path: string) => fetch(`/api/lang/diagnostics?${q({ path })}`).then(json<Diagnostic[]>),
  file: (path: string) => fetch(`/api/file?${q({ path })}`).then(json<{ path: string; text: string }>),
}
