// the Codex adapter, against a stand-in for its CLI that records what it was given and answers like it
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { codex } from '../../src/agents/codex.js'
import { ask } from '../../src/ask.js'
import type { AskEvent } from '../../src/types.js'

const home = realpathSync(mkdtempSync(join(tmpdir(), 'lods-codex-')))
const root = join(home, 'repo')
const dir = join(home, 'ask')
const seen = join(home, 'asked.json')
const says = join(home, 'says.json')
const fake = join(home, 'codex.mjs')
const session = '01a2a81e-398e-7782-9c00-a0dd373c70fa'
mkdirSync(root)
writeFileSync(fake, `#!${process.execPath}
import { readFileSync, writeFileSync } from 'node:fs'
const args = process.argv.slice(2)
if (args[0] === 'features') {
  console.log(process.env.FAKE_FEATURES ?? '')
  process.exit()
}
if (args.at(-1) === '--help') {
  console.log(process.env.FAKE_HELP ?? '')
  process.exit()
}
const input = args[0] === 'debug' ? '' : readFileSync(0, 'utf-8')
writeFileSync(${JSON.stringify(seen)}, JSON.stringify({ args, input, cwd: process.cwd() }))
const { out, code } = JSON.parse(readFileSync(${JSON.stringify(says)}, 'utf-8'))
console.log(out)
process.exitCode = code
`, { mode: 0o755 })

const say = (out: unknown, code = 0) => writeFileSync(says, JSON.stringify({ out: Array.isArray(out) ? out.map((l) => (typeof l === 'string' ? l : JSON.stringify(l))).join('\n') : out, code }))
const given = () => JSON.parse(readFileSync(seen, 'utf-8')) as { args: string[]; input: string; cwd: string }
const run = async (more: { session?: string; model?: string } = {}) => {
  const events: AskEvent[] = []
  const answered = await ask({ agent: codex, question: 'why?', view: 'toy', patch: '+x', root, dir, ...more }, (e) => events.push(e), new AbortController().signal)
  return { events, answered }
}
const message = (text: string) => ({ type: 'item.completed', item: { type: 'agent_message', text } })
const command = (c: string) => ({ type: 'item.started', item: { type: 'command_execution', command: c } })
const start = { type: 'thread.started', thread_id: session }
const end = { type: 'turn.completed', usage: {} }

process.env.LODS_CODEX = fake
try {
  // --- an answer, step by step ---
  say([start, { type: 'turn.started' }, 'not json', message('Looking.'), command("/bin/zsh -c 'cat a.ts'"), { type: 'item.completed', item: { type: 'command_execution', command: "/bin/zsh -c 'cat a.ts'" } }, message('Because.'), end])
  const { events, answered } = await run()
  assert.deepEqual(events, [
    { type: 'session', id: session },
    { type: 'text', text: 'Looking.' },
    { type: 'tool', name: 'Read', target: join(root, 'a.ts') },
    { type: 'text', text: '\n\nBecause.' },
    { type: 'done' },
  ], 'an answer streams as steps, its messages as paragraphs')
  assert.ok(answered)

  // --- an older version, which refuses to start over a feature it does not know ---
  const features = () => codex.command({ role: '', prompt: '', root, dir }).args.find((a) => a.startsWith('features='))
  assert.ok(features()?.includes('multi_agent_v2=false'), 'all are named when it does not list them')
  process.env.FAKE_FEATURES = 'hooks   stable   true\nmulti_agent   stable   true\nother   stable   true'
  assert.equal(features(), 'features={hooks=false,multi_agent=false}', 'only those it knows are turned off')
  delete process.env.FAKE_FEATURES
  const flags = (at?: string) => codex.command({ role: '', prompt: '', root, dir, session: at }).args.includes('--no-subagents')
  assert.ok(!flags(), 'nor is it given a flag it does not know')
  process.env.FAKE_HELP = '      --no-subagents'
  assert.ok(flags() && !flags(session), 'one that knows it starts without subagents, and a follow-up keeps that')
  delete process.env.FAKE_HELP

  // --- a linked worktree keeps its history in the main checkout ---
  const git = (...args: string[]) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd: root, stdio: 'ignore' })
  const permissions = (at: string) => codex.command({ role: '', prompt: '', root: at, dir }).args.find((a) => a.startsWith('permissions='))!
  git('init', '-q')
  git('commit', '-q', '--allow-empty', '-m', 'init')
  git('worktree', 'add', '-q', join(home, 'linked'))
  assert.ok(permissions(join(home, 'linked')).includes(`${JSON.stringify(join(root, '.git'))}="read"`), 'which can be read too')
  assert.ok(!permissions(root).includes('.git'), 'and needs no mention in the main one')

  // --- what it may do, on a new conversation and on one carried on ---
  const fresh = given()
  await run({ session, model: 'gpt-x' })
  const resumed = given()
  assert.equal(fresh.cwd, root, 'it runs in the repository')
  assert.ok(fresh.input.includes('+x') && fresh.input.endsWith('why?'), 'the question goes in by stdin')
  assert.deepEqual([fresh.args[0], fresh.args.at(-1)], ['exec', '-'])
  assert.ok(!fresh.args.includes('-m'), 'no model named leaves the choice to Codex')
  assert.deepEqual(resumed.args.slice(0, 2), ['exec', 'resume'])
  assert.deepEqual(resumed.args.slice(-4), ['-m', 'gpt-x', session, '-'], 'a follow-up names the model and the conversation')
  for (const { args } of [fresh, resumed]) {
    for (const flag of ['--json', '--ignore-user-config', '--ignore-rules']) assert.ok(args.includes(flag), flag)
    assert.ok(!args.some((a) => /danger|bypass|--trust|^--sandbox$|^-s$/.test(a)), 'nothing opens the sandbox, or swaps it for one that reads the whole disk')
    const config = Object.fromEntries(args.flatMap((a, i) => (args[i - 1] === '-c' ? [[a.slice(0, a.indexOf('=')), a.slice(a.indexOf('=') + 1)]] : [])))
    assert.equal(config.default_permissions, '"lods"')
    assert.ok(config.permissions.includes(`":workspace_roots"={"."="read"},${JSON.stringify(dir)}="read"}`), 'the repository and the diff can be read')
    assert.ok(config.permissions.includes('network={enabled=false}') && !config.permissions.includes('write'), 'nothing written, no network')
    assert.ok([':slash_tmp', '/var/tmp', '/private/var/tmp'].every((p) => config.permissions.includes(`"${p}"="deny"`)), 'not even a temporary file')
    assert.equal(config.projects, `{${JSON.stringify(root)}={trust_level="untrusted"}}`, "the branch's .codex folder is left out")
    assert.deepEqual([config.approval_policy, config.project_doc_max_bytes, config.web_search], ['"never"', '0', '"disabled"'])
    assert.ok(['hooks', 'apps', 'plugins', 'multi_agent', 'multi_agent_v2'].every((f) => config.features.includes(`${f}=false`)))
    assert.ok(config.shell_environment_policy.includes('inherit="core"'), 'commands do not see the tokens in the environment')
    assert.ok(JSON.parse(config.developer_instructions).startsWith('You are answering questions'), 'the role is one line of TOML')
  }

  // --- commands, as what they read or look for ---
  const steps = async (c: string) => {
    say([command(c), end])
    return (await run()).events.flatMap((e) => (e.type === 'tool' ? [`${e.name} ${e.target.replace(root + '/', '')}`] : []))
  }
  const cases: [string, string[]][] = [
    [`/bin/zsh -c "sed -n '1,40p' src/a.ts"`, ['Read src/a.ts']],
    [`/bin/bash -lc 'nl -ba "my file.ts" | sed -n 1,5p'`, ['Read my file.ts']],
    [`/bin/zsh -c 'head -n 40 a.ts && tail -5 b.ts 2>/dev/null; cat c\\ d.ts'`, ['Read a.ts', 'Read b.ts', 'Read c d.ts']],
    [`/bin/zsh -c "rg -n -g '*.ts' 'foo|bar' src | head -20"`, ['Search foo|bar']],
    [`/bin/zsh -c 'grep -rn -e needle src'`, ['Search needle']],
    [`/bin/zsh -c 'rg --files src'`, ['Shell rg --files src']],
    [`/bin/zsh -c 'rg'`, ['Shell rg']],
    ['git show HEAD:a.ts', ['Shell git show HEAD:a.ts']],
    [`cat ${dir}/0123456789ab.patch`, [`Read ${dir}/0123456789ab.patch`]],
    ['', ['Shell ']],
  ]
  for (const [c, expected] of cases) assert.deepEqual(await steps(c), expected, c)

  // --- what went wrong, in words ---
  const last = async (out: unknown, code = 1) => {
    say(out, code)
    const r = await run()
    return [r.answered, r.events.at(-1)]
  }
  const nested = JSON.stringify({ type: 'error', status: 400, error: { message: 'No such model.' } })
  assert.deepEqual(await last([start, { type: 'error', message: nested }, { type: 'turn.failed', error: { message: nested } }]), [false, { type: 'error', message: 'No such model.' }], "the sentence is taken out of the API's reply")
  assert.deepEqual(await last([{ type: 'turn.failed', error: { message: 'stream disconnected' } }]), [false, { type: 'error', message: 'stream disconnected' }])
  assert.deepEqual(await last([{ type: 'turn.failed' }]), [false, { type: 'error', message: 'Codex stopped before it answered' }])
  assert.deepEqual(await last([{ type: 'error', message: 'Reconnecting... 1/5' }, message('ok'), end], 0), [true, { type: 'done' }], 'a connection found again is no failure')
  assert.deepEqual(await last([start], 3), [false, { type: 'error', message: 'Codex exited with code 3' }])

  // --- models ---
  const model = (slug: string, priority: number, description?: string, visibility = 'list') => ({ slug, priority, description, visibility, display_name: slug.toUpperCase() })
  say(JSON.stringify({ models: [model('b', 2, 'Previous generation model.'), model('h', 0, 'Hidden.', 'hide'), model('a', 1, 'The best.'), model('c', 3, 'Legacy model.'), model('d', 4)] }))
  assert.deepEqual((await codex.models(root)).map((m) => [m.value, m.name, m.older]), [['default', 'Default (A)', false], ['a', 'A', false], ['b', 'B', true], ['c', 'C', true], ['d', 'D', false]], 'the ones it shows, best first, and which one is the default')
  assert.deepEqual(given().args, ['debug', 'models'], 'no question is spent')
  assert.notEqual(given().cwd, root, "and the branch's settings are not in reach")
  for (const [out, code] of [['{"models":[]}', 0], ['{}', 0], ['oops', 0], ['{"models":[]}', 1]] as const) {
    say(out, code)
    assert.deepEqual(await codex.models(root), [], `no models from ${out}`)
  }

  // --- not installed ---
  process.env.LODS_CODEX = join(home, 'no-such-codex')
  assert.deepEqual((await run()).events, [{ type: 'error', message: codex.missing }], 'a missing CLI is explained')
  assert.deepEqual(await codex.models(root), [])
  delete process.env.LODS_CODEX
  assert.equal(codex.bin(), 'codex')
} finally {
  rmSync(home, { recursive: true, force: true })
}
console.log('codex ok')
