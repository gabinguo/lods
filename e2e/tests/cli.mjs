import { execFileSync, spawn, spawnSync } from 'node:child_process'; import { createServer } from 'node:net'; import { mkdirSync, rmSync, writeFileSync } from 'node:fs'; import { join } from 'node:path'; import assert from 'node:assert/strict'
import { here, noAgents, runs } from '../fixtures.mjs'; import { serverEnv } from '../coverage-rig.mjs'
const cli = join(process.env.LODS_BUILD ?? join(here, '../dist'), 'cli.js'); const root = join(runs, 'cli'); rmSync(root, { recursive: true, force: true })
const repo = join(root, 'repo'); const plain = join(root, 'plain'); mkdirSync(repo, { recursive: true }); mkdirSync(plain)
const env = { ...process.env, ...noAgents, ...serverEnv(), LODS_STATE: join(root, 'state'), GIT_CEILING_DIRECTORIES: root }
const lods = (args, cwd = repo) => { const r = spawnSync('node', [cli, ...args], { cwd, env, encoding: 'utf8', timeout: 20000 }); return { code: r.status, out: r.stdout + r.stderr } }
execFileSync('git', ['init', '-q'], { cwd: repo }); writeFileSync(join(repo, 'a.txt'), 'one\n')
assert.match(lods(['--help']).out, /review, like old days/); assert.equal(lods(['--help']).code, 0)
let r = lods([], plain); assert.equal(r.code, 1); assert.match(r.out, /not inside a git repository/)
r = lods(['--clear'], plain); assert.equal(r.code, 1); assert.match(r.out, /must run inside the repository/)
r = lods(['main', 'other']); assert.equal(r.code, 1); assert.match(r.out, /expected one base, got 2/)
r = lods(['-p', 'abc']); assert.equal(r.code, 1); assert.match(r.out, /not a port: abc/)
r = lods(['--no-open', '--host', '203.0.113.7']); assert.equal(r.code, 1, 'an address that is not ours is refused in one line'); assert.match(r.out, /^lods: .*EADDRNOTAVAIL/m)
const busy = createServer(); await new Promise((d) => busy.listen(0, '127.0.0.1', d)); const port = busy.address().port
const taken = await new Promise((d) => { let out = ''; const c = spawn('node', [cli, '--no-open', '-p', String(port)], { cwd: repo, env }); c.stderr.on('data', (x) => (out += x)); c.on('close', (code) => d({ code, out })) })
assert.equal(taken.code, 1); assert.match(taken.out, new RegExp(`port ${port} is already in use`)); busy.close()
// what is saved can be listed, then forgotten, one repository or all of them
lods(['--clear-all']); assert.match(lods(['--state']).out, /nothing saved yet/); assert.match(lods(['--clear']).out, /Nothing saved for this repository/); assert.match(lods(['--clear-all']).out, /Nothing saved/)
const serve = (args) => new Promise((d) => { let out = ''; const c = spawn('node', [cli, '--no-open', ...args], { cwd: repo, env }); const on = (x) => { out += x; const m = /running at (\S+)/.exec(out); if (m && (!args.length || /There is no login/.test(out))) d({ c, out, url: m[1] }) }; c.stdout.on('data', on); c.stderr.on('data', on) })
const stop = ({ c }) => new Promise((d) => { c.once('close', d); c.kill() })
const comment = async (s) => { const res = await fetch(`${s.url}/api/comments`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ filePath: 'a.txt', side: 'additions', lineNumber: 1, lineContent: 'one', body: 'x' }) }); assert.equal(res.status, 201) }
let s = await serve([]); await comment(s); await stop(s); assert.match(lods(['--state']).out, /1 comments/); assert.match(lods(['--clear']).out, /Cleared the saved review for .*repo/); assert.match(lods(['--state']).out, /nothing saved yet/)
s = await serve([]); await comment(s); await stop(s); assert.match(lods(['--clear-all']).out, /Cleared 1 saved review\./)
s = await serve(['--host', '0.0.0.0']); assert.match(s.out, /127\.0\.0\.1/); assert.match(s.out, /Anyone who can reach this machine/); await stop(s)
