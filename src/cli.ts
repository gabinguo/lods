#!/usr/bin/env node
import { parseArgs } from 'node:util'
import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'
import { isGitRepo } from './git.js'
import { startServer } from './server.js'

const { values, positionals } = parseArgs({
  options: {
    port: { type: 'string', short: 'p', default: '0' },
    host: { type: 'string', default: '127.0.0.1' },
    'no-open': { type: 'boolean', default: false },
    config: { type: 'string', short: 'c' },
    help: { type: 'boolean', short: 'h' },
  },
  allowPositionals: true,
})

if (values.help) {
  console.log(`review-lods — local, keyboard-first code review

Usage: review-lods [base] [options]

  base                 Review commits since <base> (e.g. main) plus the worktree.
                       Accepts a range too (main..feature). Omit to review the
                       worktree against HEAD.
  -p, --port <port>    Port (default: random free port)
      --host <host>    Bind address (default: 127.0.0.1)
      --no-open        Don't open the browser
  -c, --config <file>  Language/environment config (default: .review-lods.json in the repo)

Config example (.review-lods.json):
  { "typescript": { "root": "packages/web" },
    "python": { "venv": ".venv" } }`)
  process.exit(0)
}

if (!isGitRepo()) {
  console.error('review-lods: not inside a git repository')
  process.exit(1)
}

const here = dirname(fileURLToPath(import.meta.url))
const port = await startServer({
  port: Number(values.port),
  host: values.host,
  clientDir: resolve(here, 'client'),
  base: positionals[0] ?? null,
  config: values.config,
})
const url = `http://${values.host === '0.0.0.0' ? '127.0.0.1' : values.host}:${port}`
console.log(`review-lods running at ${url}`)
if (!values['no-open']) (await import('open')).default(url)
