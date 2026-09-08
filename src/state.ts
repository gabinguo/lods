import { createHash } from 'node:crypto'
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { homedir } from 'node:os'
import { basename, join } from 'node:path'

/**
 * One place for everything a review remembers: comments, review rounds, and
 * which files you have marked viewed. Keeping it out of the repositories under
 * review means a long review survives restarts without scattering state across
 * every project, and there is a single directory to clear.
 */
export function stateRoot(): string {
  const base = process.env.LODS_STATE || join(process.env.XDG_STATE_HOME || join(homedir(), '.local', 'state'), 'lods')
  return base
}

/** The directory holding one repository's review state. */
export function stateDir(repoRoot: string): string {
  const key = `${basename(repoRoot)}-${createHash('sha256').update(repoRoot).digest('hex').slice(0, 8)}`
  const dir = join(stateRoot(), key)
  mkdirSync(dir, { recursive: true })
  // Record which repository this belongs to, so `--clear-all` can list them.
  const marker = join(dir, 'repo.json')
  if (!existsSync(marker)) writeFileSync(marker, JSON.stringify({ repoRoot }, null, 2))
  return dir
}

/**
 * Earlier versions wrote into `.git/lods`. Move that across the first
 * time so an in-progress review is not lost, and leave the old copy alone.
 */
export function migrateFromGitDir(gitDir: string, dir: string) {
  const old = join(gitDir, 'lods')
  if (!existsSync(old)) return
  for (const name of ['comments.json', 'patchsets.json']) {
    const from = join(old, name)
    const to = join(dir, name)
    if (existsSync(from) && !existsSync(to)) copyFileSync(from, to)
  }
}

/**
 * Write a state file so a crash mid-write cannot leave a half-written one
 * behind: every save here rewrites the whole file, and a review's comments are
 * not something to lose to a laptop closing at the wrong moment. Rename within
 * the same directory is atomic on every platform we run on.
 */
export function writeJson(file: string, value: unknown) {
  mkdirSync(dirname(file), { recursive: true })
  const tmp = `${file}.${process.pid}.tmp`
  writeFileSync(tmp, JSON.stringify(value, null, 2))
  renameSync(tmp, file)
}

/** Small JSON file with a default, for state that is a plain value. */
export class JsonFile<T> {
  constructor(private file: string, private fallback: T) {}
  read(): T {
    try {
      return existsSync(this.file) ? (JSON.parse(readFileSync(this.file, 'utf-8')) as T) : this.fallback
    } catch {
      return this.fallback
    }
  }
  write(value: T): T {
    writeJson(this.file, value)
    return value
  }
}

export interface StoredRepo {
  dir: string
  repoRoot: string
  comments: number
  rounds: number
  viewed: number
}

/** Every repository with saved review state, for `--clear-all` and `--state`. */
export function listState(): StoredRepo[] {
  const root = stateRoot()
  if (!existsSync(root)) return []
  const count = (dir: string, name: string) => {
    try {
      const v = JSON.parse(readFileSync(join(dir, name), 'utf-8'))
      return Array.isArray(v) ? v.length : Object.keys(v).length
    } catch {
      return 0
    }
  }
  return readdirSync(root)
    .map((entry) => join(root, entry))
    .filter((dir) => existsSync(join(dir, 'repo.json')))
    .map((dir) => ({
      dir,
      repoRoot: JSON.parse(readFileSync(join(dir, 'repo.json'), 'utf-8')).repoRoot as string,
      comments: count(dir, 'comments.json'),
      rounds: count(dir, 'patchsets.json'),
      viewed: count(dir, 'viewed.json'),
    }))
}

/** Forget one repository's review, or every one of them. */
export function clearState(repoRoot?: string): StoredRepo[] {
  const targets = repoRoot ? listState().filter((s) => s.repoRoot === repoRoot) : listState()
  for (const t of targets) rmSync(t.dir, { recursive: true, force: true })
  return targets
}
