import type { AgentId, AskAgent, AskContext, AskEvent, AskModel, Blame, Comment, Meta, Patchset } from '../types'
import type { Scope } from './scope'

/** the server answered, and refused: `message` is its own reason */
export class Refused extends Error {}
const json = async <T>(r: Response): Promise<T> => {
  if (r.ok) return r.json()
  const said = await r.text()
  let reason = said
  try {
    reason = JSON.parse(said).error ?? said
  } catch {
    // not JSON: the text is the reason
  }
  throw new Refused(reason || `the server answered ${r.status}`)
}
/** what went wrong, in words fit for the page */
export const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e)).replace(/^fatal: /, '')
const send = (method: string, url: string, body?: unknown) =>
  fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined })

/**
 * A GET that the page polls. The server tags each answer with a version; this
 * sends back the tag it holds, and a 304 resolves to `undefined` — the caller
 * keeps what it has, and a large patch is neither sent nor parsed again.
 * The browser's own cache is bypassed, so a 304 reaches this code at all.
 */
const tags = new Map<string, { tag: string }>()
const polled = async <T>(url: string): Promise<T | undefined> => {
  const held = tags.get(url)
  const r = await fetch(url, { cache: 'no-store', headers: held ? { 'If-None-Match': held.tag } : {} })
  if (r.status === 304) return undefined
  const value = await json<T>(r)
  const tag = r.headers.get('ETag')
  if (tag) tags.set(url, { tag })
  else tags.delete(url)
  return value
}
/** Forget the version held for a URL, so the next ask returns the value again. */
export const forget = (url: string) => tags.delete(url)
export const diffUrl = (commit: string) => `/api/diff?commit=${encodeURIComponent(commit)}`

/** one side of a changed picture, for an <img> */
export const imageUrl = (path: string, oid: string, commit: string) => `/api/image?${q({ path, oid, commit })}`

export type Versions = { old: string; new: string } | null

const q = (o: Record<string, string | number>) => new URLSearchParams(Object.entries(o).map(([k, v]) => [k, String(v)])).toString()

/** Ask an agent about the review; `on` hears each step of the answer as it arrives. Resolves when it ends. */
async function ask(body: { agent: AgentId; question: string; session?: string; commit: string; context?: AskContext; model?: string }, signal: AbortSignal, on: (e: AskEvent) => void) {
  const r = await fetch('/api/ask', { method: 'POST', signal, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  if (!r.ok) {
    const said = await r.json().catch(() => null)
    throw new Error(said?.error ?? `the server answered ${r.status}`)
  }
  const reader = r.body!.pipeThrough(new TextDecoderStream()).getReader()
  let rest = ''
  let ended = false
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    const lines = (rest + value).split('\n')
    rest = lines.pop()!
    for (const l of lines) {
      if (!l.startsWith('data: ')) continue
      const e = JSON.parse(l.slice(6)) as AskEvent
      if (e.type === 'done' || e.type === 'error') ended = true
      on(e)
    }
  }
  if (!ended) throw new Error('the answer was cut short: is lods still running?')
}

export const api = {
  ask,
  /** the agents installed on this machine */
  askAgents: () => fetch('/api/ask/agents').then(json<AskAgent[]>),
  askModels: (agent: AgentId) => fetch(`/api/ask/models?${q({ agent })}`).then(json<AskModel[]>),
  // undefined: unchanged since the last answer
  meta: () => polled<Meta>('/api/meta'),
  diff: (commit: string) => polled<{ patch: string; large?: Record<string, number> }>(diffUrl(commit)),
  comments: () => polled<Comment[]>('/api/comments'),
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
  /** Both versions of many files at once, in the order asked; null for one the server would not read. */
  fileVersionsMany: (files: { path: string; oldOid: string; newOid: string }[], commit: string) =>
    send('POST', '/api/file-versions', { files, commit }).then(json<{ files: Versions[] }>).then((r) => r.files),
  /** every file of the project, changed or not */
  projectFiles: () => fetch('/api/files').then(json<string[]>),
  scope: () => fetch('/api/scope').then(json<Scope>),
  setScope: (s: Scope) => send('PUT', '/api/scope', s).then(json<Scope>),
  viewed: () => fetch('/api/viewed').then(json<Record<string, string[]>>),
  setViewed: (view: string, files: Record<string, string | null>) => send('PUT', '/api/viewed', { view, files }).then(json<Record<string, string[]>>),
  viewedHunks: () => fetch('/api/viewed-hunks').then(json<Record<string, Record<string, string[]>>>),
  setViewedHunks: (view: string, files: Record<string, string[]>) =>
    send('PUT', '/api/viewed-hunks', { view, files }).then(json<Record<string, Record<string, string[]>>>),
  prefs: () => fetch('/api/prefs').then(json<Record<string, unknown>>),
  setPrefs: (p: Record<string, unknown>) => send('PUT', '/api/prefs', p).then(json<Record<string, unknown>>),
  setBase: (base: string | null) => send('PUT', '/api/base', { base }).then(json<{ base: string | null }>),
  // `same`: the worktree is as it was at the latest round, which comes back instead of a new one
  markRound: () => send('POST', '/api/patchsets').then(json<Patchset & { same?: true }>),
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

/**
 * A poll runs whether or not anything changed, and a fresh array from the server
 * is always a new reference: storing it re-renders the page, which the diff
 * renderer repaints. Keep the old value when the data is equal and React skips it.
 */
export const unchanged = <T>(next: T) => (prev: T | null): T => (JSON.stringify(prev) === JSON.stringify(next) ? (prev as T) : next)
