// the repositories the browser tests review. Built once into a temp folder and
// copied from there, so no test touches this checkout or your own saved reviews.
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

export const here = dirname(fileURLToPath(import.meta.url))
/** real path: macOS reaches its temp folder through a link, and git answers with the real one */
export const work = join(realpathSync(tmpdir()), 'lods-e2e')

/** where the tests of one run keep their copies: two runs at once must not clear each other's */
export const runs = process.env.LODS_E2E_RUNS ?? join(work, 'runs')

// this repository as it was at one commit: the tests name its files and lines, so it must not move
const PINNED = 'f459ec1868284e646dcff22db7b3fe7104b19aeb'
const git = (cwd, ...args) =>
  execFileSync('git', ['-c', 'user.name=e2e', '-c', 'user.email=e2e@example.invalid', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', ...args], { cwd, stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 1 << 28 })

function branch(dir) {
  try {
    git(here, 'cat-file', '-e', `${PINNED}^{commit}`)
  } catch {
    throw new Error(`the browser tests review this repository at ${PINNED.slice(0, 7)}, which this clone does not have. Run: git fetch --unshallow`)
  }
  git(here, 'clone', '-q', '--no-checkout', resolve(here, '..'), dir)
  git(dir, 'checkout', '-q', '-B', 'master', PINNED)
  // only what is pinned: branches that come and go in this clone must not show up in a test
  git(dir, 'remote', 'remove', 'origin')
  for (const b of git(dir, 'for-each-ref', '--format=%(refname:short)', 'refs/heads').toString().trim().split('\n')) if (b !== 'master') git(dir, 'branch', '-qD', b)
}

/** 400 changed files in a project of 20000 */
function big(dir) {
  const path = (i) => join(dir, `packages/p${i % 60}/src/mod${i % 17}/file${i}.ts`)
  const lines = (i) => [...Array.from({ length: 30 }, (_, j) => `export const v${j} = ${j * i}`), '']
  mkdirSync(dir, { recursive: true })
  git(dir, 'init', '-q', '-b', 'main')
  for (let i = 0; i < 20000; i++) {
    mkdirSync(dirname(path(i)), { recursive: true })
    writeFileSync(path(i), lines(i).join('\n'))
  }
  git(dir, 'add', '-A')
  git(dir, 'commit', '-qm', 'base')
  for (let i = 0; i < 20000; i += 50) {
    const l = lines(i)
    l[5] = 'export const changed = true'
    l.splice(20, 0, '// a new line', 'export function added(a: number) {', '  return a + 1', '}')
    writeFileSync(path(i), l.join('\n'))
  }
  git(dir, 'add', '-A')
  git(dir, 'commit', '-qm', 'change')
}

const BUILD = { branch, big }
/** no agent at all, whatever this machine has: a test must never see, let alone run, a real one */
export const noAgents = Object.fromEntries(['LODS_CLAUDE', 'LODS_CODEX', 'LODS_AGY'].map((k) => [k, join(here, 'no-such-agent')]))
/** the folder of one fixture, building it when it is not there yet */
export function fixture(name) {
  const dir = join(work, 'fixtures', name)
  if (existsSync(dir)) return dir
  // built aside and renamed, so a run cut short never leaves half a repository behind
  const part = `${dir}.${process.pid}`
  rmSync(part, { recursive: true, force: true })
  mkdirSync(dirname(dir), { recursive: true })
  BUILD[name](part)
  try {
    renameSync(part, dir)
  } catch (e) {
    rmSync(part, { recursive: true, force: true })
    if (!existsSync(dir)) throw e
  }
  return dir
}
export const buildAll = () => Object.keys(BUILD).forEach(fixture)
