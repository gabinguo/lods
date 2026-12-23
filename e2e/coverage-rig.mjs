// what the browser tests record while coverage is measured; nothing at all otherwise
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const dir = process.env.LODS_COVERAGE

/** a server writes its coverage when it exits, and it is stopped by a signal */
export const serverEnv = () =>
  dir ? { NODE_V8_COVERAGE: join(dir, 'server'), NODE_OPTIONS: `--import=data:text/javascript,process.on('SIGTERM',()=>process.exit(0))` } : {}

/** the page's own script, as the browser counted it */
export function recorder(send) {
  if (!dir) return { start() {}, save() {} }
  let n = 0
  return {
    async start() {
      await send('Profiler.enable')
      await send('Profiler.startPreciseCoverage', { callCount: true, detailed: true })
    },
    async save() {
      const { result } = await send('Profiler.takePreciseCoverage').catch(() => ({ result: [] }))
      // a page loaded again reuses the compiled script, and without a fresh start Chrome then counts whole functions only
      await send('Profiler.stopPreciseCoverage')
      await send('HeapProfiler.collectGarbage')
      await this.start()
      const page = result.filter((r) => /\/assets\/index-[^/]+\.js$/.test(r.url))
      if (!page.length) return
      mkdirSync(join(dir, 'page'), { recursive: true })
      writeFileSync(join(dir, 'page', `${process.pid}-${n++}-${Math.random().toString(36).slice(2)}.json`), JSON.stringify(page))
    },
  }
}
