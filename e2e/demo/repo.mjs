// the small project the README's pictures review: a branch that adds retries to a client
import { execFileSync } from 'node:child_process'
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

const before = {
  'README.md': '# tidepool\n\nA small client for the tide station API.\n\n## Use\n\n```ts\nconst station = await fetchStation(9414290)\n```\n',
  'package.json': '{\n  "name": "tidepool",\n  "version": "1.2.0",\n  "type": "module"\n}\n',
  'tsconfig.json': '{\n  "compilerOptions": { "strict": true, "module": "ESNext", "target": "ES2022", "moduleResolution": "bundler" },\n  "include": ["src"]\n}\n',
  'src/cache.ts': `interface Entry<T> {
  value: T
  expires: number
}

const entries = new Map<string, Entry<unknown>>()

/** Run load once per key, and answer from memory until it expires. */
export async function cached<T>(key: string, ttl: number, load: () => Promise<T>): Promise<T> {
  const hit = entries.get(key)
  if (hit) return hit.value as T
  const value = await load()
  entries.set(key, { value, expires: Date.now() + ttl })
  return value
}
`,
  'src/station.ts': `import { cached } from './cache'

export interface Station {
  id: number
  name: string
  tides: { at: string; height: number }[]
}

const API = 'https://tides.example/api'

export async function fetchStation(id: number): Promise<Station> {
  return cached(\`station:\${id}\`, 60_000, async () => {
    const res = await fetch(\`\${API}/stations/\${id}\`)
    if (!res.ok) throw new Error(\`station \${id}: \${res.status}\`)
    return res.json()
  })
}
`,
}
const after = {
  'README.md': before['README.md'] + '\nA request that fails is tried again, up to five times.\n',
  'package.json': before['package.json'].replace('1.2.0', '1.3.0'),
  'src/cache.ts': before['src/cache.ts'].replace('  if (hit) return hit.value as T\n', '  if (hit && hit.expires > Date.now()) return hit.value as T\n'),
  'src/retry.ts': `export interface RetryOptions {
  /** how many more times to try after the first failure */
  retries?: number
  /** the first pause, in milliseconds; each one after it is twice as long */
  delay?: number
}

const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms))

/** Run a task, and run it again when it fails. */
export async function retry<T>(task: () => Promise<T>, options: RetryOptions = {}): Promise<T> {
  const { retries = 5, delay = 1000 } = options
  for (let attempt = 0; ; attempt++) {
    try {
      return await task()
    } catch (error) {
      if (attempt >= retries) throw error
      await sleep(delay * 2 ** attempt)
    }
  }
}
`,
  'src/station.ts': before['src/station.ts']
    .replace("import { cached } from './cache'\n", "import { cached } from './cache'\nimport { retry } from './retry'\n")
    .replace('60_000, async () => {\n', '60_000, () => retry(async () => {\n')
    .replace('    return res.json()\n  })\n', '    return res.json() as Promise<Station>\n  }))\n'),
}
/** what the agent changes once it has read the comment */
export const fixed = after['src/retry.ts']
  .replace('const sleep', '/** no single pause is longer than this */\nconst LONGEST = 30_000\n\nconst sleep')
  .replace('sleep(delay * 2 ** attempt)', 'sleep(Math.min(delay * 2 ** attempt, LONGEST))')

export function makeRepo(dir) {
  rmSync(dir, { recursive: true, force: true })
  mkdirSync(dir, { recursive: true })
  const git = (...args) => execFileSync('git', ['-c', 'user.name=Ada', '-c', 'user.email=ada@example.invalid', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', ...args], { cwd: dir, stdio: 'pipe' })
  const write = (files) => {
    for (const [path, text] of Object.entries(files)) {
      mkdirSync(dirname(join(dir, path)), { recursive: true })
      writeFileSync(join(dir, path), text)
    }
  }
  git('init', '-q', '-b', 'main')
  write(before)
  git('add', '-A')
  git('commit', '-qm', 'feat: cache stations for a minute')
  git('checkout', '-qb', 'retry-requests')
  write(after)
  git('add', '-A')
  git('commit', '-qm', 'feat: try failed requests again')
}
