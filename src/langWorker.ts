import { parentPort, workerData } from 'node:worker_threads'
import { Workspace } from './lang.js'

/**
 * The TypeScript language service, on a thread of its own. Building a program
 * takes from half a second to many seconds on a large repository, and each
 * diagnostics run is real work too: on the server's own thread, every diff
 * poll, comment save and file read waited behind it.
 */
type Ask = { id: number; op: 'definition' | 'references' | 'hover' | 'diagnostics'; path: string; line: number; col: number }

const { root, tsconfig, repoRoot } = workerData as { root: string; tsconfig?: string[]; repoRoot: string }
let ws: Workspace | null = null
let failure = ''
try {
  ws = new Workspace(root, { tsconfig, repoRoot })
} catch (e) {
  failure = (e as Error).message
}

parentPort!.on('message', (m: Ask) => {
  try {
    if (!ws) throw new Error(failure)
    const l = ws.for(m.path)
    const result = m.op === 'diagnostics' ? l.diagnostics(m.path) : l[m.op](m.path, m.line, m.col)
    parentPort!.postMessage({ id: m.id, result })
  } catch (e) {
    parentPort!.postMessage({ id: m.id, error: (e as Error).message })
  }
})
