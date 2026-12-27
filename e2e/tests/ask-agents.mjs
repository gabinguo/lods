import { start, text } from '../lib/side-lib.mjs'; import { chmodSync, mkdirSync, renameSync, writeFileSync } from 'node:fs'; import { join } from 'node:path'; import { runs } from '../fixtures.mjs'; import assert from 'node:assert/strict'
// a choice of agents: what the page shows, and what it sends. The page's own fetch answers, so nothing is run
const dir = join(runs, 'ask-agents-bin'); mkdirSync(dir, { recursive: true }); const bin = (n) => { const f = join(dir, n); writeFileSync(f, '#!/usr/bin/env node\nprocess.exit(1)\n'); chmodSync(f, 0o755); return f }
const [claude, codex, agy] = ['claude', 'codex', 'agy'].map(bin); const gone = (f) => renameSync(f, f + '.gone'); const back = (f) => renameSync(f + '.gone', f)
const SID = { claude: '11111111-1111-1111-1111-111111111111', codex: '22222222-2222-2222-2222-222222222222', agy: '33333333-3333-3333-3333-333333333333' }
const p = await start({ name: 'e2e-ask-agents', claude, codex, agy })
// sent is kept over a reload. A question with "wait" in it is never answered; `slow` holds back one agent's models
await p.cdp('Page.addScriptToEvaluateOnNewDocument', { source: `const real = window.fetch; const SID = ${JSON.stringify(SID)}; window.held = []
window.fetch = async (url, o) => {
  const u = String(url)
  if (u.startsWith('/api/ask/models')) {
    const id = new URL(u, location.href).searchParams.get('agent')
    if (window.slow === id) await new Promise((r) => window.held.push(r))
    return Response.json(window.withdrawn === id ? [{ value: 'default', name: id + ' default', description: '' }] : [{ value: 'default', name: id + ' default', description: '' }, { value: id + '-big', name: id + ' big', description: '' }])
  }
  if (u !== '/api/ask') return real(url, o)
  const b = JSON.parse(o.body); sessionStorage.setItem('sent', JSON.stringify([...JSON.parse(sessionStorage.getItem('sent') ?? '[]'), b]))
  const say = (e) => new TextEncoder().encode('data: ' + JSON.stringify(e) + '\\n\\n')
  return new Response(new ReadableStream({ start(c) {
    c.enqueue(say({ type: 'session', id: SID[b.agent] })); c.enqueue(say({ type: 'text', text: 'answer of ' + b.agent }))
    if (b.question.includes('wait')) o.signal.addEventListener('abort', () => { window.aborted = (window.aborted ?? 0) + 1; c.error(new DOMException('aborted', 'AbortError')) })
    else { c.enqueue(say({ type: 'done' })); c.close() }
  } }))
}` })
const sent = () => p.eval(`JSON.parse(sessionStorage.getItem('sent') ?? '[]')`); const last = async () => (await sent()).at(-1)
const NAME = { claude: 'Claude', codex: 'Codex', agy: 'Antigravity' }; const menu = `document.querySelector('.ask-panel .dropdown')`; const rows = `[...${menu}.querySelectorAll('.menu-title')].map((e) => e.innerText)`
const pick = async (sel, name) => { await p.click(sel); await p.until(menu); await p.clickText(name, '.ask-panel .menu-item'); await p.until(`!${menu}`); assert.ok(await p.eval(`document.activeElement.matches('.ask-box textarea')`), 'back to the question once picked') }
const agent = (v) => pick('.ask-agent', NAME[v]); const shows = (v) => p.until(`document.querySelector('.ask-agent')?.innerText.trim() === 'Ask ${NAME[v]}'`); const model = (n) => p.until(`document.querySelector('.ask-model')?.innerText.trim() === '${n}'`); const models = (v) => p.until(`document.querySelector('.ask-model')?.innerText.startsWith('${v} ')`)
const show = async () => { await p.key('i'); await p.until(`document.activeElement?.matches('.ask-box textarea')`) }; const hide = async () => { await p.key('Escape'); await p.until(`!document.querySelector('.ask-panel')`) }
const ask = async (q) => { const n = (await sent()).length; await p.eval(`(document.querySelector('.ask-box textarea').focus(), 1)`); await p.type(q); await p.key('Enter'); await p.until(`JSON.parse(sessionStorage.getItem('sent') ?? '[]').length === ${n + 1} && /answer of/.test(document.querySelector('.ask-turn:last-child .ask-answer')?.innerText)`); if (!q.includes('wait')) await p.until(`!document.querySelector('.ask-status')`) }
const pref = async () => (await p.api('/api/prefs')).askAgent; const tip = `document.querySelector('.ask-toggle').title`; const box = `document.querySelector('.ask-box textarea').value`

// one agent: no choice, as it always was
gone(codex); gone(agy); await p.goto(); await show(); await models('claude'); assert.equal(await text(p, '.ask-head h2'), 'Ask Claude'); assert.equal(await p.eval(`document.querySelector('.ask-agent')`), null)
assert.match(await text(p, '.ask-empty p'), /^Claude has the diff.*It can’t edit files or run commands\.$/); await hide()
// installed meanwhile: there the next time the panel opens, in order
back(codex); back(agy); await show(); await shows('claude'); await p.click('.ask-agent'); await p.until(menu); assert.deepEqual(await p.eval(rows), ['Claude', 'Codex', 'Antigravity'])
// the keyboard starts on the one in use, and Escape closes the menu alone and goes back to the title
assert.match(await p.eval(`document.activeElement.innerText`), /^Claude/); await p.key('ArrowDown'); assert.match(await p.eval(`document.activeElement.innerText`), /^Codex/); await p.key('Escape'); await p.until(`!${menu}`); assert.ok(await p.eval(`document.activeElement.matches('.ask-agent')`)); await shows('claude'); await p.eval(`(document.querySelector('.ask-box textarea').focus(), 1)`)

// nothing asked yet: switching only switches, everywhere the agent is named, and keeps what is typed
await p.type('typed'); await agent('codex'); await models('codex'); assert.equal(await p.eval(box), 'typed'); assert.doesNotMatch(await text(p, '.ask-panel'), /Bring back/)
assert.match(await text(p, '.ask-empty p'), /^Codex has the diff.*It can’t change files\.$/); assert.match(await p.eval(tip), /^Ask Codex about this change/); assert.equal(await p.eval(`document.querySelector('.ask-panel').getAttribute('aria-label')`), 'Ask Codex'); await p.until(`fetch('/api/prefs').then((r) => r.json()).then((x) => x.askAgent === 'codex')`)
await p.key('P', { meta: true, shift: true }); await p.until(`document.querySelector('dialog[open] input')`); await p.type('ask'); await p.until(`/Ask Codex about this change/.test(document.querySelector('.pal-list')?.innerText)`); assert.doesNotMatch(await text(p, '.pal-list'), /Claude/); await p.key('Escape'); await p.until(`!document.querySelector('dialog[open]')`)
// with the menu open a key is not one of the review's, and Enter picks
const file = (await p.state()).file; await p.click('.ask-agent'); await p.until(menu); assert.doesNotMatch(await p.eval(`${menu}.innerText`), /new conversation/); for (const k of ['v', 'j', 's']) await p.key(k); assert.equal((await p.state()).file, file); assert.ok(await p.eval(`!!${menu}`)); await p.key('ArrowUp'); await p.key('Enter'); await shows('claude'); await agent('codex'); await models('codex')

// each agent has its own model, and one's late list never lands under another
await pick('.ask-model', 'codex big'); await p.eval(`(window.slow = 'agy', 1)`); await agent('agy'); await p.until(`window.held.length`); assert.equal(await p.eval(`document.querySelector('.ask-model')`), null, "not the last agent's models while these are on their way")
await agent('codex'); await model('codex big'); await p.eval(`(window.slow = null, window.held.forEach((r) => r()), 1)`); await p.wait(300); await model('codex big')
await agent('claude'); await models('claude'); await model('claude default'); await pick('.ask-model', 'claude big'); await agent('codex'); await models('codex')
const prefs = await p.api('/api/prefs'); assert.equal(prefs.askModel, 'claude-big'); assert.equal(prefs['askModel:codex'], 'codex-big')

// a conversation is one agent's: switching starts another, without its session, and the first can come back
await p.eval(`(document.querySelector('.ask-box textarea').select(), 1)`); await ask('one'); let b = await last(); assert.deepEqual([b.agent, b.session, b.model], ['codex', undefined, 'codex-big'])
await ask('two'); assert.equal((await last()).session, SID.codex); await p.type('unsent'); await p.click('.ask-agent'); await p.until(menu); assert.match(await p.eval(`${menu}.innerText`), /Another agent starts a new conversation/); await p.clickText('Codex', '.ask-panel .menu-item'); assert.equal(await p.eval(`document.querySelectorAll('.ask-turn').length`), 2, 'the one in use, picked again, changes nothing'); await agent('claude'); await shows('claude'); await p.until(`document.querySelector('.ask-empty')`); assert.equal(await p.eval(box), 'unsent'); assert.match(await p.eval(tip), /^Ask Claude/); await p.shot('switched')
await p.clickText('Bring back the last conversation'); await shows('codex'); assert.equal(await p.eval(`document.querySelectorAll('.ask-turn').length`), 2); assert.equal(await p.eval(box), 'unsent'); assert.match(await p.eval(tip), /^Ask Codex/)
await p.eval(`(document.querySelector('.ask-box textarea').select(), 1)`); await ask('three'); b = await last(); assert.deepEqual([b.agent, b.session], ['codex', SID.codex]); await agent('claude'); await ask('four'); b = await last(); assert.deepEqual([b.agent, b.session, b.model], ['claude', undefined, 'claude-big'])

// switching stops an answer, as New does
await ask('wait here'); await p.until(`document.querySelector('.ask-status')`); await agent('codex'); await p.until(`window.aborted === 1 && document.querySelector('.ask-empty') && !document.querySelector('.ask-status')`); await ask('five'); b = await last(); assert.deepEqual([b.agent, b.session], ['codex', undefined])
await p.wait(200); assert.doesNotMatch(await text(p, '.ask-log'), /answer of claude/)

// a reloaded tab shows the agent of its conversation, whatever another tab has preferred since; New stays with it
await p.api('/api/prefs', 'PUT', { askAgent: 'agy' }); await p.goto(); await p.until(`/^Ask Codex/.test(${tip})`); await show(); await shows('codex'); await ask('six'); assert.equal((await last()).session, SID.codex); await p.click('[aria-label="Start a new conversation"]'); await p.until(`document.querySelector('.ask-empty')`); await shows('codex'); assert.ok(await p.eval(`document.activeElement.matches('.ask-box textarea')`))
// a model withdrawn since falls back to the default
await p.eval(`(window.withdrawn = 'codex', 1)`); await hide(); await show(); await model('codex default'); await ask('seven'); b = await last(); assert.deepEqual([b.agent, b.model], ['codex', undefined])

// the agent is removed: its conversation keeps its name and offers a way out, then the first one installed steps in, and the choice is remembered
gone(codex); await hide(); await show(); await p.click('.ask-agent'); await p.until(`${menu} && ${rows}.join() === 'Claude,Antigravity,Codex'`); await p.key('Escape'); await shows('codex'); await p.click('[aria-label="Start a new conversation"]'); await shows('claude'); assert.match(await p.eval(tip), /^Ask Claude/); await ask('eight'); b = await last(); assert.deepEqual([b.agent, b.session], ['claude', undefined]); assert.equal(await pref(), 'codex')
back(codex)
// a conversation from before there was a choice was with Claude
const key = await p.eval(`Object.keys(sessionStorage).find((k) => k.startsWith('lods:ask:'))`); const { identifier } = await p.cdp('Page.addScriptToEvaluateOnNewDocument', { source: `sessionStorage.setItem(${JSON.stringify(key)}, ${JSON.stringify(JSON.stringify({ session: SID.claude, turns: [{ question: 'old', answer: 'older' }] }))})` })
await p.goto(); await p.cdp('Page.removeScriptToEvaluateOnNewDocument', { identifier }); await show(); await shows('claude'); await ask('nine'); b = await last(); assert.deepEqual([b.agent, b.session], ['claude', SID.claude])
// help names nobody
await hide(); await p.key('?'); await p.until(`document.querySelector('.help-panel')`); assert.doesNotMatch(await text(p, '.help-panel'), /Claude/)
assert.deepEqual(p.errors, []); await p.stop()
