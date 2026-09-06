#!/usr/bin/env node
import { parseArgs } from 'node:util'
import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'
import { isGitRepo } from './git.js'
import { portInUse, startServer } from './server.js'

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

  base                 Review commits since <base> (e.g. origin/dev) plus the
                       worktree. Compares from the merge base, so upstream work
                       that landed after you branched stays out of the review.
                       Accepts a range too (main..feature) or a commit sha.
                       Omit to review the worktree against HEAD.
                       Pass it plainly — unlike diffx, there is no "--".
  -p, --port <port>    Port (default: random free port)
      --host <host>    Bind address (default: 127.0.0.1)
      --no-open        Don't open the browser
  -c, --config <file>  Language/environment config (default: .review-lods.json in the repo)

Config example (.review-lods.json):
  { "typescript": { "root": "packages/web" },
    "python": { "venv": ".venv" } }`)
  process.exit(0)
}

// diffx takes raw git-diff args after `--`; review-lods takes a single base, so
// a `--` here silently swallows later flags (a `-p` after it becomes a base).
if (positionals.length > 1) {
  console.error(
    `review-lods: expected one base, got ${positionals.length}: ${positionals.join(' ')}\n` +
      `Pass the base on its own, with flags before it — no "--" is needed:\n` +
      `  review-lods origin/dev -p 4747`,
  )
  process.exit(1)
}

if (!isGitRepo()) {
  console.error('review-lods: not inside a git repository')
  process.exit(1)
}

const here = dirname(fileURLToPath(import.meta.url))

if (await portInUse(Number(values.port), values.host)) {
  console.error(`review-lods: port ${values.port} is already in use. Pick another with -p, or stop what is on it.`)
  process.exit(1)
}

let port: number
try {
  port = await startServer({
    port: Number(values.port),
    host: values.host,
    clientDir: resolve(here, 'client'),
    base: positionals[0] ?? null,
    config: values.config,
  })
} catch (e) {
  console.error(`review-lods: ${(e as Error).message}`)
  process.exit(1)
}
const url = `http://${values.host === '0.0.0.0' ? '127.0.0.1' : values.host}:${port}`
console.log(`review-lods running at ${url}`)
if (!values['no-open']) (await import('open')).default(url)
