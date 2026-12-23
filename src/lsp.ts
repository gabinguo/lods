import { spawn, type ChildProcess } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { extname, isAbsolute, join, relative } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import type { LspServer } from './config.js'
import type { Diagnostic, Location } from './lang.js'

type Json = Record<string, unknown>
interface Pos { line: number; character: number }
interface LspLocation { uri: string; range: { start: Pos; end: Pos } }
interface LspLocationLink { targetUri: string; targetSelectionRange?: { start: Pos }; targetRange: { start: Pos } }
interface LspDiagnostic { range: { start: Pos }; message: string; code?: number | string; severity?: number }

/**
 * Minimal LSP client over stdio: enough for definition / references / hover /
 * diagnostics on files the reviewer clicks. One process per configured language.
 * shortcut: no incremental sync, no cancellation; didOpen per request re-sends
 * the whole file. Fine for click-driven use.
 */
export class LspClient {
  private proc: ChildProcess
  private buf = Buffer.alloc(0)
  private seq = 0
  private pending = new Map<number, { resolve: (v: unknown) => void; reject: (e: Error) => void }>()
  private diagStore = new Map<string, LspDiagnostic[]>()
  private diagWaiters = new Map<string, (() => void)[]>()
  private opened = new Map<string, { version: number; text: string }>()
  private ready: Promise<void>
  /** the process is gone: every request would fail, so the owner starts a new client */
  dead = false
  readonly root: string

  constructor(readonly name: string, readonly cfg: LspServer, readonly repoRoot: string) {
    this.root = cfg.root ? join(repoRoot, cfg.root) : repoRoot
    const [cmd, ...args] = cfg.command
    this.proc = spawn(cmd, args, { cwd: this.root, env: { ...process.env, ...cfg.env }, stdio: ['pipe', 'pipe', 'pipe'] })
    this.proc.on('error', (e) => this.failAll(new Error(`${name}: cannot start "${cfg.command.join(' ')}": ${e.message}`)))
    this.proc.on('exit', (code) => this.failAll(new Error(`${name}: language server exited (${code})`)))
    this.proc.stdout!.on('data', (d: Buffer) => this.onData(d))
    this.proc.stderr!.on('data', () => {}) // keep the pipe drained
    this.ready = this.initialize()
    // nobody may be waiting yet; a failed start is reported by the request that needs it
    this.ready.catch(() => {})
    this.proc.stdin!.on('error', () => {}) // a write to a server that just died is reported by failAll
  }

  private failAll(e: Error) {
    this.dead = true
    for (const p of this.pending.values()) p.reject(e)
    this.pending.clear()
  }

  private async initialize() {
    await this.request('initialize', {
      processId: process.pid,
      rootUri: pathToFileURL(this.root).href,
      workspaceFolders: [{ uri: pathToFileURL(this.root).href, name: this.name }],
      initializationOptions: this.cfg.settings ?? {},
      capabilities: { textDocument: { publishDiagnostics: {}, hover: { contentFormat: ['plaintext', 'markdown'] } } },
    })
    this.notify('initialized', {})
    if (this.cfg.settings) this.notify('workspace/didChangeConfiguration', { settings: this.cfg.settings })
  }

  // ---- JSON-RPC plumbing ----
  private send(msg: Json) {
    const body = JSON.stringify({ jsonrpc: '2.0', ...msg })
    this.proc.stdin!.write(`Content-Length: ${Buffer.byteLength(body)}\r\n\r\n${body}`)
  }
  private notify(method: string, params: unknown) {
    this.send({ method, params })
  }
  private request(method: string, params: unknown): Promise<unknown> {
    const id = ++this.seq
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject })
      this.send({ id, method, params })
      setTimeout(() => {
        if (this.pending.delete(id)) reject(new Error(`${this.name}: ${method} timed out`))
      }, 15_000)
    })
  }
  private onData(d: Buffer) {
    this.buf = Buffer.concat([this.buf, d])
    for (;;) {
      const headerEnd = this.buf.indexOf('\r\n\r\n')
      if (headerEnd === -1) return
      const m = /Content-Length: (\d+)/i.exec(this.buf.subarray(0, headerEnd).toString())
      if (!m) return void (this.buf = this.buf.subarray(headerEnd + 4))
      const len = Number(m[1])
      if (this.buf.length < headerEnd + 4 + len) return
      const msg = JSON.parse(this.buf.subarray(headerEnd + 4, headerEnd + 4 + len).toString()) as Json
      this.buf = this.buf.subarray(headerEnd + 4 + len)
      this.onMessage(msg)
    }
  }
  private onMessage(msg: Json) {
    if (typeof msg.id === 'number' && ('result' in msg || 'error' in msg)) {
      const p = this.pending.get(msg.id)
      this.pending.delete(msg.id)
      if (!p) return
      if (msg.error) p.reject(new Error(`${this.name}: ${(msg.error as { message: string }).message}`))
      else p.resolve(msg.result)
      return
    }
    if (msg.method === 'textDocument/publishDiagnostics') {
      const { uri, diagnostics } = msg.params as { uri: string; diagnostics: LspDiagnostic[] }
      this.diagStore.set(uri, diagnostics)
      for (const w of this.diagWaiters.get(uri) ?? []) w()
      this.diagWaiters.delete(uri)
      return
    }
    // servers ask for config / register capabilities; answer politely. Their ids may be text
    if (msg.id !== undefined && msg.method) {
      if (msg.method === 'workspace/configuration') {
        const items = (msg.params as { items: { section?: string }[] }).items
        this.send({ id: msg.id, result: items.map((i) => (i.section ? section(this.cfg.settings, i.section) : this.cfg.settings) ?? null) })
      } else {
        this.send({ id: msg.id, result: null })
      }
    }
  }

  // ---- document + position helpers ----
  /** Paths on the wire are relative to the repository, not to this server's root. */
  private uri(path: string) {
    return pathToFileURL(isAbsolute(path) ? path : join(this.repoRoot, path)).href
  }
  private async open(path: string) {
    await this.ready
    const uri = this.uri(path)
    const text = readFileSync(fileURLToPath(uri), 'utf-8')
    const prev = this.opened.get(uri)
    if (prev?.text === text) return uri
    if (prev) {
      const version = prev.version + 1
      this.opened.set(uri, { version, text })
      this.notify('textDocument/didChange', { textDocument: { uri, version }, contentChanges: [{ text }] })
    } else {
      this.opened.set(uri, { version: 1, text })
      this.notify('textDocument/didOpen', { textDocument: { uri, languageId: this.name, version: 1, text } })
    }
    this.diagStore.delete(uri) // stale until the server republishes
    return uri
  }
  private toLocation(uri: string, start: Pos): Location | null {
    let file: string
    try {
      file = fileURLToPath(uri)
    } catch {
      return null
    }
    const rel = relative(this.repoRoot, file)
    const external = rel.startsWith('..') || isAbsolute(rel)
    let preview = ''
    try {
      preview = (readFileSync(file, 'utf-8').split('\n')[start.line] ?? '').trim()
    } catch {
      /* unreadable */
    }
    return { path: external ? file : rel, external, line: start.line + 1, col: start.character, preview }
  }

  // ---- the four operations, same shapes as Lang ----
  async definition(path: string, line: number, col: number): Promise<Location[]> {
    const uri = await this.open(path)
    const res = (await this.request('textDocument/definition', { textDocument: { uri }, position: { line: line - 1, character: col } })) as null | LspLocation | (LspLocation | LspLocationLink)[]
    const list = res == null ? [] : Array.isArray(res) ? res : [res]
    return list
      .map((l) => ('targetUri' in l ? this.toLocation(l.targetUri, (l.targetSelectionRange ?? l.targetRange).start) : this.toLocation(l.uri, l.range.start)))
      .filter((x): x is Location => !!x)
  }
  async references(path: string, line: number, col: number): Promise<Location[]> {
    const uri = await this.open(path)
    const res = ((await this.request('textDocument/references', { textDocument: { uri }, position: { line: line - 1, character: col }, context: { includeDeclaration: true } })) ?? []) as LspLocation[]
    const defs = new Set((await this.definition(path, line, col)).map((d) => `${d.path}:${d.line}`))
    return res
      .slice(0, 300)
      .map((l) => {
        const loc = this.toLocation(l.uri, l.range.start)
        if (loc) loc.declaration = defs.has(`${loc.path}:${loc.line}`)
        return loc
      })
      .filter((x): x is Location => !!x)
  }
  async hover(path: string, line: number, col: number): Promise<{ text: string; docs: string } | null> {
    const uri = await this.open(path)
    const res = (await this.request('textDocument/hover', { textDocument: { uri }, position: { line: line - 1, character: col } })) as null | { contents: unknown }
    if (!res?.contents) return null
    const c = res.contents
    const parts = (Array.isArray(c) ? c : [c]).map((x) => (typeof x === 'string' ? x : (x as { value: string }).value))
    const text = parts.join('\n\n').replace(/```[a-z]*\n?/g, '').trim()
    return { text, docs: '' }
  }
  async diagnostics(path: string): Promise<Diagnostic[]> {
    const uri = await this.open(path)
    if (!this.diagStore.has(uri)) {
      await new Promise<void>((done) => {
        this.diagWaiters.set(uri, [...(this.diagWaiters.get(uri) ?? []), done])
        setTimeout(done, 4000) // server may never publish (e.g. no errors + no push); don't hang the UI
      })
    }
    return (this.diagStore.get(uri) ?? []).map((d) => ({
      line: d.range.start.line + 1,
      col: d.range.start.character,
      message: d.message,
      code: typeof d.code === 'number' ? d.code : 0,
      severity: d.severity === 1 ? 'error' : 'warning',
    }))
  }

  owns(path: string) {
    return this.cfg.extensions.includes(extname(path))
  }
  dispose() {
    this.proc.kill()
  }
}

function section(settings: unknown, path: string): unknown {
  return path.split('.').reduce<unknown>((o, k) => (o && typeof o === 'object' ? (o as Json)[k] : undefined), settings)
}
