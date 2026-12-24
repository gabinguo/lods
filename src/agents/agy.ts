import { execFile, execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import type { AskEvent, AskModel } from '../types.js'
import type { Agent, Command, Run } from './agent.js'

const bin = () => process.env.LODS_AGY || 'agy'

const NAME = 'lods'
const FILES = 'files.txt'

/**
 * What Antigravity is allowed, for this run only and never saved. The deny
 * rules win over anything in the user's own settings. Reading is allowed by
 * folder: anywhere else would ask, and with nobody to ask that is a no.
 */
const settings = (folders: string[]) => JSON.stringify({
  // the default, auto, runs commands in a sandbox and edits files without asking
  agentMode: '',
  toolPermission: 'request-review',
  allowNonWorkspaceAccess: false,
  permissions: {
    allow: folders.map((f) => `read_file(${f})`),
    ask: [],
    deny: ['command(*)', 'write_file(*)', 'read_url(*)', 'execute_url(*)', 'download_url(*)', 'mcp(*)'],
  },
})

/**
 * An agent with one tool, which opens a file. There is no other way to choose
 * the tools, and Antigravity has none that lists or searches short of a shell.
 */
const definition = (role: string) => `---
name: ${NAME}
description: Answers questions about a diff under review.
tools: [read_file]
excludeDefaultComponents: true
inheritMcp: false
inheritCustomizations: false
subagent: false
commandExecutionPolicy: "off"
---
${role}
`

/** Written only when it changed, so a question asked meanwhile never finds it half there. */
function keep(file: string, text: string) {
  try {
    if (readFileSync(file, 'utf-8') === text) return
  } catch {
    // not there yet
  }
  writeFileSync(file, text)
}

/** The paths it can open, since it cannot look for them; none when git cannot say. */
function listing(root: string): string {
  try {
    const args = ['ls-files', '-z', '--cached', '--others', '--exclude-standard', '--deduplicate']
    return execFileSync('git', args, { cwd: root, encoding: 'utf-8', maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'ignore'] }).replaceAll('\0', '\n')
  } catch {
    return ''
  }
}

function command(r: Run): Command {
  // permissions are matched against real paths, whatever links led there
  const [root, dir] = [realpathSync(r.root), realpathSync(r.dir)]
  const files = join(dir, FILES)
  keep(files, listing(root))
  const agents = join(dir, '.agents', 'agents')
  mkdirSync(agents, { recursive: true })
  keep(join(agents, `${NAME}.md`), definition([
    r.role,
    `The repository is ${root}. You can open files by absolute path, but not search or list folders: every path in it, relative to that folder, is in ${files}`,
  ].join('\n')))

  const args = ['--input-format', 'stream-json', '--output-format', 'stream-json', '--agent', NAME, '--settings', settings([root, dir]), '--disable-slash-commands']
  if (r.session) args.push('--conversation', r.session)
  if (r.model) args.push('--model', r.model)
  // it starts the MCP servers and hooks of the folder it runs in, or is given
  // with --add-dir, without asking: so it runs in lods's own, never the repository
  return { args, cwd: dir, input: JSON.stringify({ event: 'user', message: { content: r.prompt } }) + '\n' }
}

/** Why it failed, without the layers it passed through or the list of every model. */
const reason = (error: unknown) =>
  String(error || '').split('\nAvailable models:')[0].replace(/^agent executor error: (generating and executing: )?/, '').trim()

function reader(r: Run) {
  const files = join(realpathSync(r.dir), FILES)
  let step = -1
  let written = false
  return (line: string): AskEvent[] => {
    let m: any
    try {
      m = JSON.parse(line)
    } catch {
      return []
    }
    if (m?.event === 'init') return [{ type: 'session', id: m.conversation_id }]
    if (m?.event === 'step_update') {
      const s = m.step_update
      if (s?.step_type === 'agent_response' && s.text_delta) {
        // text on either side of a file read is two paragraphs, not one run-on sentence
        const gap = written && s.step_index !== step ? '\n\n' : ''
        step = s.step_index
        written = true
        return [{ type: 'text', text: gap + s.text_delta }]
      }
      // once it is done: one that was refused has not been read
      if (s?.step_type !== 'tool' || s.tool_name !== 'read_file' || s.state !== 'DONE') return []
      const target = String(s.tool_info?.parameters?.Path ?? '')
      // the list of paths is lods's own, not something in the repository
      return target === files ? [] : [{ type: 'tool', name: 'Read', target }]
    }
    if (m?.event !== 'result') return []
    const { status, error, response, denied_actions: denied } = m.result ?? {}
    if (status !== 'SUCCESS') {
      const why = reason(error)
      return [{ type: 'error', message: /^authentication (failed|required)/.test(why) ? 'Antigravity is not signed in. Run `agy` once to sign in, then ask again.' : why || 'Antigravity stopped before it answered' }]
    }
    if (written) return [{ type: 'done' }]
    if (response?.trim()) return [{ type: 'text', text: response }, { type: 'done' }]
    // a refusal ends its turn without a word, and it still calls that a success
    return [{ type: 'error', message: denied?.length ? 'Antigravity stopped: it tried to open something outside the repository, which lods does not allow' : 'Antigravity gave no answer' }]
  }
}

/** The models this account can use, as `agy models` lists them; no question goes to any. */
function models(): Promise<AskModel[]> {
  return new Promise((resolve) => {
    // away from the repository, like the questions
    execFile(bin(), ['models'], { cwd: homedir(), timeout: 15_000 }, (error, out) => {
      const found = error ? [] : out.split('\n').map((l) => l.trim().split('\t')).filter((p) => p.length === 2 && p[0] && p[1])
      const list = found.map(([value, name]) => ({ value, name, description: '', older: false }))
      resolve(list.length ? [{ value: 'default', name: 'Default', description: '', older: false }, ...list] : [])
    }).stdin?.end()
  })
}

export const agy: Agent = {
  id: 'agy',
  name: 'Antigravity',
  bin,
  missing: 'Antigravity is not on PATH. Install it from https://antigravity.google, run `agy` once to sign in, then restart lods.',
  command,
  reader,
  models,
}
