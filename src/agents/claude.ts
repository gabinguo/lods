import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import type { AskEvent, AskModel } from '../types.js'
import type { Agent } from './agent.js'

/**
 * Claude Code can read the repository and nothing else: no shell, no edits, no
 * network tools, no MCP servers, and no settings or hooks from the branch.
 */
const LOCKED = ['--restricted', '--strict-mcp-config', '--tools', 'Read,Grep,Glob', '--permission-mode', 'dontAsk']

const bin = () => process.env.LODS_CLAUDE || 'claude'

/** One line of Claude Code's stream, as what the panel needs to know; null for the rest. */
function askEvent(line: string): AskEvent | null {
  let m: any
  try {
    m = JSON.parse(line)
  } catch {
    return null
  }
  if (m.type === 'system' && m.subtype === 'init') return { type: 'session', id: m.session_id }
  if (m.type === 'stream_event') {
    const e = m.event
    // text on either side of a file read is two paragraphs, not one run-on sentence
    if (e?.type === 'content_block_start' && e.content_block?.type === 'text') return { type: 'text', text: '\n\n' }
    if (e?.type === 'content_block_delta' && e.delta?.type === 'text_delta') return { type: 'text', text: e.delta.text }
    return null
  }
  if (m.type === 'assistant') {
    const tool = m.message?.content?.find?.((b: any) => b.type === 'tool_use')
    return tool ? { type: 'tool', name: tool.name, target: String(tool.input?.file_path ?? tool.input?.pattern ?? '') } : null
  }
  if (m.type === 'result') {
    if (!m.is_error) return { type: 'done' }
    return { type: 'error', message: String(m.result || m.errors?.join('\n') || 'Claude Code stopped before it answered') }
  }
  return null
}

/**
 * The models this account can use, asked of Claude Code each time so a new one
 * shows up without a new lods. It answers from its own start-up handshake, the
 * one its SDK uses: no question goes to a model, so it costs nothing. Empty
 * when it cannot say, and the panel then goes without a choice of model.
 */
function models(root: string): Promise<AskModel[]> {
  return new Promise((resolve) => {
    const args = ['-p', ...LOCKED, '--no-session-persistence', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose']
    const child = spawn(bin(), args, { cwd: root, stdio: ['pipe', 'pipe', 'ignore'], timeout: 15_000 })
    let found: AskModel[] = []
    child.stdin.on('error', () => {})
    child.stdin.end(JSON.stringify({ type: 'control_request', request_id: 'models', request: { subtype: 'initialize' } }) + '\n')
    createInterface({ input: child.stdout }).on('line', (line) => {
      try {
        const m = JSON.parse(line)
        if (m.type === 'control_response') found = readModels(m.response?.response?.models)
      } catch {
        // not a line meant for us
      }
    })
    child.on('error', () => resolve([]))
    child.on('close', () => resolve(found))
  })
}

function readModels(list: unknown): AskModel[] {
  if (!Array.isArray(list)) return []
  const known = list.filter((m) => typeof m?.value === 'string' && typeof m.displayName === 'string')
  return known.map((m) => {
    // "Default" alone does not say which model answers
    const same = m.value === 'default' && known.find((o) => o !== m && o.resolvedModel && o.resolvedModel === m.resolvedModel)
    return { value: m.value, name: same ? `Default (${same.displayName})` : m.displayName, description: String(m.description ?? ''), older: m.overflow === true }
  })
}

export const claude: Agent = {
  id: 'claude',
  name: 'Claude',
  bin,
  missing: 'Claude Code is not on PATH. Install it from https://claude.com/claude-code, run `claude` once to sign in, then restart lods.',
  command: (r) => {
    const args = ['-p', ...LOCKED, '--add-dir', r.dir, '--output-format', 'stream-json', '--include-partial-messages', '--verbose', '--append-system-prompt', r.role]
    if (r.session) args.push('--resume', r.session)
    if (r.model) args.push('--model', r.model)
    return { args, input: r.prompt }
  },
  reader: () => (line) => {
    const e = askEvent(line)
    return e ? [e] : []
  },
  models,
}
