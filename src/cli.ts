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
    state: { type: 'boolean' },
    clear: { type: 'boolean' },
    'clear-all': { type: 'boolean' },
    help: { type: 'boolean', short: 'h' },
  },
  allowPositionals: true,
})

if (values.help) {
  console.log(`lods: review, like old days. Local, keyboard-first code review for git.

Usage: lods [base] [options]

  base                 Review commits since <base> (e.g. origin/dev) plus the
                       worktree. Compares from the merge base, so upstream work
                       that landed after you branched stays out of the review.
                       Accepts a range too (main..feature) or a commit sha.
                       Omit to review the worktree against HEAD.
                       Pass it plainly: there is no "--" before it.
  -p, --port <port>    Port (default: random free port)
      --host <host>    Bind address (default: 127.0.0.1)
      --no-open        Don't open the browser
  -c, --config <file>  Language/environment config (default: .lods.json in the repo)
      --state          Show where reviews are saved, and what is saved
      --clear          Forget this repository's review (comments, rounds, viewed)
      --clear-all      Forget every saved review

Config example (.lods.json):
  { "typescript": { "root": "packages/web" },
    "python": { "venv": ".venv" } }`)
  process.exit(0)
}

// diffx takes raw git-diff args after `--`; lods takes a single base, so
// a `--` here silently swallows later flags (a `-p` after it becomes a base).
if (positionals.length > 1) {
  console.error(
    `lods: expected one base, got ${positionals.length}: ${positionals.join(' ')}\n` +
      `Pass the base on its own, with flags before it — no "--" is needed:\n` +
      `  lods origin/dev -p 4747`,
  )
  process.exit(1)
}

if (values.state || values.clear || values['clear-all']) {
  const { clearState, listState, stateRoot } = await import('./state.js')
  if (values['clear-all']) {
    const gone = clearState()
    console.log(gone.length ? `Cleared ${gone.length} saved review${gone.length > 1 ? 's' : ''}.` : 'Nothing saved.')
  } else if (values.clear) {
    if (!isGitRepo()) {
      console.error('lods: --clear must run inside the repository whose review you want to forget')
      process.exit(1)
    }
    const { repoRoot } = await import('./git.js')
    const gone = clearState(repoRoot())
    console.log(gone.length ? `Cleared the saved review for ${gone[0].repoRoot}.` : 'Nothing saved for this repository.')
  } else {
    const saved = listState()
    console.log(`Reviews are saved in ${stateRoot()}`)
    if (!saved.length) console.log('  (nothing saved yet)')
    for (const s of saved) {
      console.log(`  ${s.repoRoot}\n    ${s.comments} comments · ${s.rounds} rounds · ${s.viewed} views with progress`)
    }
  }
  process.exit(0)
}

if (!isGitRepo()) {
  console.error('lods: not inside a git repository')
  process.exit(1)
}

const here = dirname(fileURLToPath(import.meta.url))

const wantedPort = Number(values.port)
if (!Number.isInteger(wantedPort) || wantedPort < 0 || wantedPort > 65535) {
  console.error(`lods: not a port: ${values.port}`)
  process.exit(1)
}

if (await portInUse(Number(values.port), values.host)) {
  console.error(`lods: port ${values.port} is already in use. Pick another with -p, or stop what is on it.`)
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
  console.error(`lods: ${(e as Error).message}`)
  process.exit(1)
}
const wildcard = values.host === '0.0.0.0' || values.host === '::'
const url = `http://${wildcard ? '127.0.0.1' : values.host.includes(':') ? `[${values.host}]` : values.host}:${port}`
console.log(`lods running at ${url}`)
if (wildcard) {
  console.error(
    `lods: listening on every network interface. Anyone who can reach this machine on port ${port}\n` +
      `      can read the files of this repository and write review comments. There is no login.`,
  )
}
if (!values['no-open']) (await import('open')).default(url)
