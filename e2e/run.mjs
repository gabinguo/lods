// runs the browser tests: npm run e2e, or npm run e2e -- <part of a name>
import { spawn } from 'node:child_process'
import { existsSync, readdirSync, rmSync } from 'node:fs'
import { availableParallelism } from 'node:os'
import { join } from 'node:path'
import { buildAll, here, runs as shared } from './fixtures.mjs'

if (typeof WebSocket === 'undefined') fail('the browser tests need Node 22 or newer')
if (!process.env.LODS_BUILD && !existsSync(join(here, '../dist/cli.js'))) fail('no build to test: run npm run build first')
function fail(message) {
  console.error(message)
  process.exit(1)
}
try {
  buildAll()
} catch (e) {
  fail(e.message)
}

const files = readdirSync(join(here, 'tests')).filter((f) => f.endsWith('.mjs') && f.includes(process.argv[2] ?? ''))
if (!files.length) fail(`no test matches ${process.argv[2]}`)
const runs = `${shared}-${process.pid}`
const failed = []
const flaky = []
const run = (file) =>
  new Promise((done) => {
    let out = ''
    const child = spawn(process.execPath, [join(here, 'tests', file)], { env: { ...process.env, LODS_E2E_RUNS: runs } })
    child.stdout.on('data', (d) => (out += d))
    child.stderr.on('data', (d) => (out += d))
    child.on('close', (code) => done({ ok: code === 0, out }))
  })
let next = 0
async function lane() {
  while (next < files.length) {
    const file = files[next++]
    const first = await run(file)
    if (first.ok) continue
    // a busy machine can fail a test that times a real browser: tried once more, but never silently
    const again = await run(file)
    ;(again.ok ? flaky : failed).push(`${file}\n${first.out.slice(-1200)}${again.ok ? '' : `\nand the second try:\n${again.out.slice(-1200)}`}`)
  }
}
// each test runs a server and a browser of its own, so half the cores leave the machine usable; CI has no one waiting on it
const cores = availableParallelism()
await Promise.all(Array.from({ length: Math.max(1, Math.min(8, process.env.CI ? cores : Math.floor(cores / 2))) }, lane))
for (const f of flaky) console.log(`FLAKY, passed on the second try: ${f}\n`)
for (const f of failed) console.log(`FAILED: ${f}\n`)
console.log(`${files.length - failed.length} of ${files.length} browser tests passed`)
// over a gigabyte of browser profiles and copies: kept only when there is something to look into
if (failed.length) console.log(`what they left behind is in ${runs}`)
else rmSync(runs, { recursive: true, force: true, maxRetries: 3 })
process.exit(failed.length ? 1 : 0)
