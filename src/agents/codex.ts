import { execFile, execFileSync } from 'node:child_process'
import { realpathSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve, sep } from 'node:path'
import type { AskEvent, AskModel } from '../types.js'
import type { Agent, Run } from './agent.js'

const bin = () => process.env.LODS_CODEX || 'codex'

// JSON's escapes are all TOML's too, so a multi-line string survives the command line
const toml = (s: string) => JSON.stringify(s)

/** Codex has no tool that only reads: it runs shell commands, so it is told which ones the sandbox leaves it. */
const HOW = 'You read by running commands in a sandbox that cannot write or reach the network. Search with `rg`, read with `cat` or `sed -n`, and use `git show` for older versions.'

/** The .git a linked worktree shares with its main checkout, which is outside the folder it may read; none in a main checkout. */
function history(root: string): string[] {
  try {
    const shared = realpathSync(execFileSync('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'], { cwd: root, encoding: 'utf-8', stdio: ['ignore', 'pipe', 'ignore'] }).trim())
    return shared.startsWith(root + sep) ? [] : [shared]
  } catch {
    return []
  }
}

/** what a question has no use for, or what would act outside the sandbox */
const OFF = ['hooks', 'apps', 'plugins', 'image_generation', 'browser_use', 'computer_use', 'memories', 'goals', 'shell_snapshot', 'view_image', 'multi_agent', 'multi_agent_v2']

/** What this version of Codex says about itself, asked away from the repository; empty when it cannot. */
function about(...args: string[]): string {
  try {
    return execFileSync(bin(), args, { cwd: tmpdir(), encoding: 'utf-8', timeout: 5000, stdio: ['ignore', 'pipe', 'ignore'] })
  } catch {
    return ''
  }
}

/** Those this version has: it refuses to start over a name it does not know. All of them when it cannot say. */
function known(): string[] {
  const names = new Set(about('features', 'list').split('\n').map((l) => l.split(/\s/)[0]))
  return names.has('hooks') ? OFF.filter((f) => names.has(f)) : OFF
}

/**
 * Codex reads by running shell commands, so what holds it is the sandbox those
 * run in: the repository, the diff and the system's own files can be read,
 * nothing can be written and there is no network. The user's settings are left
 * out along with the branch's, all but the sign-in and ~/.codex/AGENTS.md.
 * Every run is given all of it, one that carries on a conversation too.
 */
function locked(r: Run): string[] {
  // the sandbox and the trust list both go by real paths
  const root = realpathSync(r.root)
  const readable = [realpathSync(r.dir), ...history(root)].map((d) => `${toml(d)}="read"`).join(',')
  const config = {
    // not --sandbox read-only: that one lets it read the whole disk
    default_permissions: '"lods"',
    // ":minimal" is what programs need to start, and would open the temporary folders for writing
    permissions: `{lods={filesystem={":minimal"="read",":slash_tmp"="deny","/var/tmp"="deny","/private/var/tmp"="deny",":workspace_roots"={"."="read"},${readable}},network={enabled=false}}}`,
    // no .codex folder from the branch: its MCP servers would run outside the sandbox
    projects: `{${toml(root)}={trust_level="untrusted"}}`,
    // refused, not asked: nobody is there to answer
    approval_policy: '"never"',
    // no AGENTS.md from the branch
    project_doc_max_bytes: '0',
    skills: '{include_instructions=false,bundled={enabled=false}}',
    web_search: '"disabled"',
    features: `{${known().map((f) => `${f}=false`).join(',')}}`,
    // commands see no tokens from the shell lods was started in; git stops at a ~/.gitconfig it may not read
    shell_environment_policy: '{inherit="core",set={GIT_CONFIG_GLOBAL="/dev/null"}}',
    allow_login_shell: 'false',
    developer_instructions: toml(`${r.role}\n${HOW}`),
  }
  return ['--json', '--ignore-user-config', '--ignore-rules', '--skip-git-repo-check', ...Object.entries(config).flatMap(([k, v]) => ['-c', `${k}=${v}`])]
}

/** A shell command as lists of words, one for each program it runs. Close enough to say what is being read. */
function programs(script: string): string[][] {
  const all: string[][] = [[]]
  for (const [, space, end, word] of script.matchAll(/([ \t]+)|(\|\|?|&&?|;|\n)|((?:'[^']*'|"(?:\\[^]|[^"\\])*"|\\[^]|[^\s'"\\|&;])+|[^])/g)) {
    if (end) all.push([])
    else if (!space) all.at(-1)!.push(word.replace(/'([^']*)'|"((?:\\[^]|[^"\\])*)"|\\([^])/g, (_, single, double, one) => single ?? double?.replace(/\\(["\\$`])/g, '$1') ?? one))
  }
  return all.filter((p) => p.length)
}

/** What a command does, as the panel shows it: files read, text searched for, or the command itself. */
function steps(command: string, root: string): AskEvent[] {
  // Codex wraps what the model wrote: /bin/zsh -c '…'
  const outer = programs(command)[0] ?? []
  const script = /(^|\/)(ba|z)?sh$/.test(outer[0] ?? '') && /^-l?c$/.test(outer[1] ?? '') ? (outer[2] ?? '') : command
  const found = programs(script).flatMap(([program, ...args]): AskEvent[] => {
    // a redirection is not a file being read, and neither is a line count: head -n 40
    const words = args.filter((a, i) => !/^-|^\d*[<>]|^\d+$/.test(a) && !/^(-[egtABCm]|--glob|--type)$/.test(args[i - 1] ?? ''))
    if (program === 'sed') words.shift()
    if (['cat', 'nl', 'head', 'tail', 'sed'].includes(program)) return words.map((w) => ({ type: 'tool', name: 'Read', target: resolve(root, w) }))
    if (['rg', 'grep'].includes(program) && !args.includes('--files')) {
      const pattern = args[args.indexOf('-e') + 1]
      const target = args.includes('-e') ? pattern : words[0]
      return target ? [{ type: 'tool', name: 'Search', target }] : []
    }
    return []
  })
  return found.length ? found : [{ type: 'tool', name: 'Shell', target: script.trim().slice(0, 80) }]
}

/** The sentence inside an error, which can be the API's whole JSON reply. */
function reason(message: unknown): string {
  const text = String(message ?? '')
  try {
    const inner = JSON.parse(text)
    return String(inner.error?.message ?? inner.message ?? inner.detail ?? text)
  } catch {
    return text || 'Codex stopped before it answered'
  }
}

function reader(run: Run) {
  let spoke = false
  return (line: string): AskEvent[] => {
    let m: any
    try {
      m = JSON.parse(line)
    } catch {
      return []
    }
    if (m.type === 'thread.started') return [{ type: 'session', id: m.thread_id }]
    if (m.type === 'item.started' && m.item?.type === 'command_execution') return steps(String(m.item.command), run.root)
    if (m.type === 'item.completed' && m.item?.type === 'agent_message') {
      // text on either side of a file read is two paragraphs, not one run-on sentence
      const text = (spoke ? '\n\n' : '') + m.item.text
      spoke = true
      return [{ type: 'text', text }]
    }
    if (m.type === 'turn.completed') return [{ type: 'done' }]
    if (m.type === 'turn.failed') return [{ type: 'error', message: reason(m.error?.message) }]
    // may only be a reconnection: the end of the turn, when there is one, comes later and replaces it
    if (m.type === 'error') return [{ type: 'error', message: reason(m.message) }]
    return []
  }
}

/** The models in Codex's catalog, which it prints without asking a model anything. */
function models(): Promise<AskModel[]> {
  return new Promise((done) => {
    // not run in the repository, whose settings have no say in this
    execFile(bin(), ['debug', 'models'], { cwd: tmpdir(), timeout: 15_000, maxBuffer: 32 << 20 }, (failed, out) => {
      try {
        done(failed ? [] : readModels(JSON.parse(out).models))
      } catch {
        done([])
      }
    })
  })
}

function readModels(list: any[]): AskModel[] {
  const shown = list
    .filter((m) => m?.visibility === 'list' && typeof m.slug === 'string')
    .sort((a, b) => a.priority - b.priority)
    .map((m) => {
      const description = String(m.description ?? '')
      // the catalog has no field for it, only these words
      return { value: m.slug, name: String(m.display_name ?? m.slug), description, older: /^(legacy|previous generation)\b/i.test(description) }
    })
  if (!shown.length) return []
  // without a model named, and with the user's settings left out, Codex takes the first
  return [{ value: 'default', name: `Default (${shown[0].name})`, description: shown[0].description, older: false }, ...shown]
}

export const codex: Agent = {
  id: 'codex',
  name: 'Codex',
  bin,
  missing: 'Codex is not on PATH. Install it from https://developers.openai.com/codex/cli, run `codex` once to sign in, then restart lods.',
  command: (r) => {
    const args = r.session ? ['exec', 'resume'] : ['exec']
    // newer models keep their subagents when only the feature is off, and older versions do not
    // know the flag. A resumed conversation keeps the choice, and its command has no such flag
    if (!r.session && about('exec', '--help').includes('--no-subagents')) args.push('--no-subagents')
    args.push(...locked(r))
    if (r.model) args.push('-m', r.model)
    if (r.session) args.push(r.session)
    return { args: [...args, '-'], input: r.prompt }
  },
  reader,
  models,
}
