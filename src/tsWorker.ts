import { existsSync, readdirSync } from 'node:fs'
import { Worker } from 'node:worker_threads'
import { fileURLToPath } from 'node:url'
import type { Diagnostic, Location } from './lang.js'

/**
 * The server's handle on the TypeScript language service, which runs in a
 * worker thread (see langWorker.ts): a hover, a jump or a file's diagnostics
 * is answered there, and the server goes on answering everything else.
 * Started on first use, and again after a crash.
 */
export class TsWorker {
  private worker: Worker | null = null
  private next = 0
  private waiting = new Map<number, { done: (v: unknown) => void; fail: (e: Error) => void }>()

  constructor(private data: { root: string; tsconfig?: string[]; repoRoot: string }) {}

  private start(): Worker {
    if (this.worker) return this.worker
    // built, the worker is the .js beside this file; run from source, the .ts, through tsx registered in the worker
    const built = fileURLToPath(new URL('./langWorker.js', import.meta.url))
    const w = existsSync(built)
      ? new Worker(built, { workerData: this.data })
      : new Worker(
          // tsx found from here, not from the working directory, which is the repository under review
          `import(${JSON.stringify(import.meta.resolve('tsx/esm/api'))}).then((t) => { t.register(); return import(${JSON.stringify(new URL('./langWorker.ts', import.meta.url).href)}) })`,
          { eval: true, workerData: this.data },
        )
    w.on('message', (m: { id: number; result?: unknown; error?: string }) => {
      const p = this.waiting.get(m.id)
      if (!p) return
      this.waiting.delete(m.id)
      if (!this.waiting.size) w.unref()
      m.error !== undefined ? p.fail(new Error(m.error)) : p.done(m.result)
    })
    const lost = (e: Error) => {
      if (this.worker !== w) return
      this.worker = null
      for (const p of this.waiting.values()) p.fail(e)
      this.waiting.clear()
    }
    w.on('error', lost)
    w.on('exit', (code) => lost(new Error(`the TypeScript service stopped (exit ${code})`)))
    // an idle language service must not keep the process alive, a busy one
    // must; set after the listeners, since adding one takes the reference back
    w.unref()
    return (this.worker = w)
  }

  private ask<T>(op: string, path: string, line = 0, col = 0): Promise<T> {
    const w = this.start()
    const id = ++this.next
    return new Promise<T>((done, fail) => {
      if (!this.waiting.size) w.ref()
      this.waiting.set(id, { done: done as (v: unknown) => void, fail })
      w.postMessage({ id, op, path, line, col })
    })
  }

  definition = (path: string, line: number, col: number) => this.ask<Location[]>('definition', path, line, col)
  references = (path: string, line: number, col: number) => this.ask<Location[]>('references', path, line, col)
  hover = (path: string, line: number, col: number) => this.ask<{ text: string; docs: string } | null>('hover', path, line, col)
  diagnostics = (path: string) => this.ask<Diagnostic[]>('diagnostics', path)

  dispose() {
    this.worker?.terminate()
    this.worker = null
  }
}

/** Why there is no TypeScript service at this root, or null when there can be one. */
export function tsMissing(root: string, tsconfig?: string[]): string | null {
  if (tsconfig?.length) return null
  try {
    if (readdirSync(root).some((f) => /^tsconfig.*\.json$/.test(f))) return null
  } catch {
    /* no such directory: said below */
  }
  return `no tsconfig*.json in ${root} — set typescript.root / typescript.tsconfig in .lods.json`
}
