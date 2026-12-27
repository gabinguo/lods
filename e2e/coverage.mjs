// npm run coverage: npm test and the browser tests together, counted against src
import { spawn } from 'node:child_process'
import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { CoverageReport } from 'monocart-coverage-reports'
import { here } from './fixtures.mjs'

const root = resolve(here, '..')
const out = join(root, 'coverage')
const raw = join(out, 'raw')
const build = join(out, 'build')
const bin = (name) => join(root, 'node_modules/.bin', name)
const run = (command, args, env = {}) =>
  new Promise((done) => {
    const child = spawn(command, args, { cwd: root, stdio: 'inherit', env: { ...process.env, ...env } })
    child.on('close', (code) => done(code === 0))
  })

// --report reads the last run again
if (!process.argv.includes('--report')) {
  rmSync(out, { recursive: true, force: true })
  // a build of its own, with the maps that lead back to the source
  const built = await Promise.all([
    run(bin('tsc'), ['-p', 'tsconfig.server.json', '--outDir', build, '--inlineSourceMap', '--inlineSources']),
    run(bin('vite'), ['build', '--logLevel', 'error', '--sourcemap', 'inline', '--outDir', join(build, 'client')]),
  ])
  if (built.includes(false)) process.exit(1)
  // a failed test still leaves a report to read, and fails the run at its end
  const passed = await Promise.all([
    ...['test.ts', 'tests/agents/codex.ts', 'tests/agents/agy.ts'].map((f) => run(bin('tsx'), [f], { NODE_V8_COVERAGE: join(raw, 'unit') })),
    run(process.execPath, [join(here, 'run.mjs')], { LODS_COVERAGE: raw, LODS_BUILD: build }),
  ])
  if (passed.includes(false)) process.exitCode = 1
}

const report = new CoverageReport({
  name: 'lods',
  outputDir: join(out, 'report'),
  reports: ['v8'],
  entryFilter: (e) => /\/(src|coverage\/build)\/|\/assets\/index-/.test(e.url) && !e.url.includes('node_modules'),
  sourceFilter: (path) => /(^|\/)src\/.*\.tsx?$/.test(path) && !path.includes('node_modules'),
  sourcePath: (path) => path.slice(path.search(/src\/(?!.*\/src\/)/)),
  all: { dir: ['src'], filter: { '**/types.ts': false, '**/*.ts': true, '**/*.tsx': true } },
  cleanCache: true,
})
for (const kind of ['unit', 'server']) if (existsSync(join(raw, kind))) await report.addFromDir(join(raw, kind))
const assets = join(build, 'client/assets')
const source = Object.fromEntries(readdirSync(assets).filter((f) => /^index-.*\.js$/.test(f)).map((f) => [f, readFileSync(join(assets, f), 'utf8')]))
for (const file of readdirSync(join(raw, 'page')))
  await report.add(JSON.parse(readFileSync(join(raw, 'page', file), 'utf8')).map((e) => ({ ...e, url: e.url.replace(/^https?:\/\/[^/]+/, ''), source: source[e.url.split('/').pop()] })))
const { files } = await report.generate()

// a line counts when any of the code on it ran
const counted = files.map((f) => {
  const source = readFileSync(join(root, f.sourcePath), 'utf8').split('\n')
  const lines = Object.entries(f.data.lines).filter(([n]) => /\w/.test(source[n - 1]))
  return { path: f.sourcePath, total: lines.length, missed: lines.filter(([, hits]) => hits === 0).map(([n]) => `${n.padStart(5)}  ${source[n - 1].slice(0, 150)}`) }
})
const total = counted.reduce((n, f) => n + f.total, 0)
const missed = counted.reduce((n, f) => n + f.missed.length, 0)
const percent = (100 * (total - missed)) / total

// --missing prints the code nothing ran, optionally only in files with this in their name
const at = process.argv.indexOf('--missing')
if (at > 0) for (const f of counted) if (f.missed.length && f.path.includes(process.argv[at + 1] ?? '')) console.log(`\n${f.path}\n${f.missed.join('\n')}`)

// what is reached stays reached: CI fails below this
const FLOOR = 98
console.log(`\n${percent.toFixed(2)}% of the lines ran: ${total - missed} of ${total}. The report is in coverage/report/index.html`)
// what the README's badge shows, in the form shields.io reads. Cut, not rounded: 99.96 is not 100
writeFileSync(join(out, 'report/badge.json'), JSON.stringify({ schemaVersion: 1, label: 'coverage', message: `${Math.floor(percent * 10) / 10}%`, color: '1a7f37' }))
if (percent < FLOOR) {
  console.error(`at least ${FLOOR}% are expected: npm run coverage -- --report --missing lists the rest`)
  process.exitCode = 1
}
