// isolated lods + headless Chrome. usage: const p = await start({ name:'me', repo:'branch', base:'HEAD~4', width:1440, height:900, dark:false }); ... await p.stop()
import { spawn } from 'node:child_process'
import { mkdirSync, rmSync, writeFileSync, readFileSync, existsSync, cpSync } from 'node:fs'
import { join } from 'node:path'
import { recorder, serverEnv } from './coverage-rig.mjs'
import { fixture, here, noAgents, runs } from './fixtures.mjs'

const CHROME = [process.env.CHROME, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find((f) => f && existsSync(f))
if (!CHROME) throw new Error('no Chrome found: set CHROME to its path')
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
// a browser killed a moment ago can still be writing there
const GONE = { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }
const live = new Set()
const reap = () => { for (const c of live) c.kill('SIGKILL') }
process.on('exit', reap); for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => process.exit(1))
// a shared CI machine runs several tests on slow cores: colours that take 2s at a desk can take 25 there
const [PATIENCE, LIMIT] = process.env.CI ? [45_000, 240_000] : [15_000, 100_000]
setTimeout(() => { console.error(`rig: ${LIMIT / 1000}s limit, stopping`); process.exit(2) }, LIMIT).unref()
export async function start({ name = 'x', repo = 'branch', base = 'HEAD~4', width = 1440, height = 900, dark = false, build = process.env.LODS_BUILD ?? join(here, '../dist'), keep = false, scale = 1, cwd: own = null, claude = join(here, 'fake-claude.mjs'), codex = noAgents.LODS_CODEX, agy = noAgents.LODS_AGY } = {}) {
  const run = join(runs, name); if (!keep) rmSync(run, GONE); mkdirSync(run, { recursive: true })
  // small fixture: a private copy, so files can be edited. big: shared, do not edit it
  let cwd = own ?? fixture(repo)
  if (!own && repo !== 'big') { const copy = join(run, 'review-demo'); if (!existsSync(copy)) cpSync(cwd, copy, { recursive: true }); cwd = copy }
  const srv = spawn('node', [join(build, 'cli.js'), ...(base ? [base] : []), '--no-open'], { cwd, env: { ...process.env, LODS_STATE: join(run, 'state'), LODS_CLAUDE: claude, LODS_CODEX: codex, LODS_AGY: agy, ...serverEnv() } }); live.add(srv)
  let out = ''; srv.stdout.on('data', (d) => (out += d)); srv.stderr.on('data', (d) => (out += d))
  for (let i = 0; i < 200 && !/running at (\S+)/.test(out); i++) await wait(50)
  const url = /running at (\S+)/.exec(out)?.[1]; if (!url) throw new Error('server: ' + out)
  const prof = join(run, 'chrome'); rmSync(prof, GONE)
  // a CI machine has no mouse, and would be shown the layout for touch
  const mouse = '--blink-settings=primaryHoverType=2,availableHoverTypes=2,primaryPointerType=4,availablePointerTypes=4'
  const ch = spawn(CHROME, ['--headless=new', mouse, '--remote-debugging-port=0', `--user-data-dir=${prof}`, '--no-first-run', '--hide-scrollbars', `--window-size=${width},${height}`, 'about:blank'], { stdio: 'ignore' }); live.add(ch)
  const portFile = join(prof, 'DevToolsActivePort'); for (let i = 0; i < 200 && !existsSync(portFile); i++) await wait(50)
  await wait(100); const port = readFileSync(portFile, 'utf8').split('\n')[0]
  const tab = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === 'page')
  const ws = new WebSocket(tab.webSocketDebuggerUrl); await new Promise((r) => (ws.onopen = r))
  let id = 0; const pend = new Map(), errors = []
  ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id) { const p = pend.get(d.id); pend.delete(d.id); d.error ? p[1](new Error(d.error.message)) : p[0](d.result) } else if (d.method === 'Runtime.exceptionThrown') errors.push(d.params.exceptionDetails.exception?.description ?? d.params.exceptionDetails.text); else if (d.method === 'Runtime.consoleAPICalled' && d.params.type === 'error') errors.push(d.params.args.map((a) => a.value ?? a.description).join(' ')) }
  const send = (method, params = {}) => new Promise((r, j) => { pend.set(++id, [r, j]); ws.send(JSON.stringify({ id, method, params })) })
  const coverage = recorder(send)
  // leaving a page throws away what it recorded, so that is saved first
  const cdp = async (method, params = {}) => { if (/^Page\.(navigate|reload)/.test(method) || /\blocation\b/.test(params.expression ?? '')) await coverage.save(); return send(method, params) }
  await coverage.start()
  await cdp('Runtime.enable'); await cdp('Page.enable')
  await cdp('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: scale, mobile: false })
  await cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: dark ? 'dark' : 'light' }] })
  await cdp('Browser.grantPermissions', { permissions: ['clipboardReadWrite', 'clipboardSanitizedWrite'] }).catch(() => {})
  const p = {
    url, cwd, cdp, wait, errors, serverLog: () => out,
    async eval(js) { const r = await cdp('Runtime.evaluate', { expression: `(async()=>{${/\breturn\b/.test(js) ? js : 'return (' + js + ')'}})()`, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description); return r.result.value },
    async goto(u = url) { await cdp('Page.navigate', { url: u }); await p.until(`document.querySelector('.main .file, .empty')`) },
    async until(expr, ms = PATIENCE) { const t = Date.now(); while (Date.now() - t < ms) { if (await p.eval(`!!(${expr})`).catch(() => false)) return Date.now() - t; await wait(30) } throw new Error(`timeout: ${expr}\nthe page: ${JSON.stringify(await p.state().catch(() => null))}`) },
    // real key events. key('v'), key('P',{meta:true}), key('Escape'), key('S',{shift:true})
    async key(k, { meta, shift, alt, ctrl } = {}) { const named = { Enter: 13, Escape: 27, Tab: 9, Backspace: 8, ArrowUp: 38, ArrowDown: 40, ArrowLeft: 37, ArrowRight: 39, Home: 36, End: 35, ' ': 32 }; const mods = (alt ? 1 : 0) | (ctrl ? 2 : 0) | (meta ? 4 : 0) | (shift ? 8 : 0); const text = k.length === 1 && !meta && !ctrl ? k : k === 'Enter' ? '\r' : undefined; const base = { key: k, code: /^[a-z]$/i.test(k) ? 'Key' + k.toUpperCase() : named[k] ? (k === ' ' ? 'Space' : k) : '', modifiers: mods, windowsVirtualKeyCode: named[k] ?? k.toUpperCase().charCodeAt(0) }; await cdp('Input.dispatchKeyEvent', { type: 'keyDown', text, ...base }); await cdp('Input.dispatchKeyEvent', { type: 'keyUp', ...base }); await wait(60) },
    async type(s) { await cdp('Input.insertText', { text: s }); await wait(60) },
    async at(sel) { const r = await p.eval(`const e=typeof ${JSON.stringify(sel)}==='string'&&document.querySelector(${JSON.stringify(sel)}); if(!e) return null; e.scrollIntoView({block:'nearest'}); const b=e.getBoundingClientRect(); return [b.left+b.width/2,b.top+b.height/2]`); if (!r) throw new Error('no element ' + sel); return r },
    // click('selector') or click(x, y); real mouse events
    async click(a, b, o = {}) { const [x, y] = typeof a === 'string' ? await p.at(a) : [a, b]; const c = { x, y, button: o.button ?? 'left', clickCount: 1, modifiers: o.meta ? 4 : o.shift ? 8 : o.alt ? 1 : 0 }; await cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y }); await cdp('Input.dispatchMouseEvent', { type: 'mousePressed', ...c }); await cdp('Input.dispatchMouseEvent', { type: 'mouseReleased', ...c }); await wait(80) },
    async clickText(t, within = 'button, [role=button], [role=tab], [role=option], a') { const ok = await p.eval(`const e=[...document.querySelectorAll(${JSON.stringify(within)})].find(e=>e.getBoundingClientRect().width&&e.innerText.replace(/\\s+/g,' ').includes(${JSON.stringify(t)})); if(!e) return null; e.scrollIntoView({block:'nearest'}); const b=e.getBoundingClientRect(); return [b.left+b.width/2,b.top+b.height/2]`); if (!ok) throw new Error('no text ' + t); await p.click(ok[0], ok[1]) },
    async hover(a, b) { const [x, y] = typeof a === 'string' ? await p.at(a) : [a, b]; await cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y }); await wait(80) },
    async drag(x1, y1, x2, y2) { await cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x: x1, y: y1 }); await cdp('Input.dispatchMouseEvent', { type: 'mousePressed', x: x1, y: y1, button: 'left', clickCount: 1 }); for (let i = 1; i <= 8; i++) await cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x: x1 + ((x2 - x1) * i) / 8, y: y1 + ((y2 - y1) * i) / 8, button: 'left', buttons: 1 }); await cdp('Input.dispatchMouseEvent', { type: 'mouseReleased', x: x2, y: y2, button: 'left', clickCount: 1 }); await wait(100) },
    async wheel(x, y, dy) { await cdp('Input.dispatchMouseEvent', { type: 'mouseWheel', x, y, deltaX: 0, deltaY: dy }); await wait(150) },
    // saves <file>.png in the run's temp folder and returns its path
    async shot(file) { const r = await cdp('Page.captureScreenshot', { format: 'png' }); const f = join(run, file + '.png'); writeFileSync(f, Buffer.from(r.data, 'base64')); return f },
    async size(w, h) { await cdp('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false }); await wait(200) },
    api: (path, method = 'GET', body) => fetch(url + path, { method, headers: { 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) }).then((r) => r.json()),
    async state() { return p.eval(`({file:document.querySelector('.main .file')?.id.slice(5),hunk:document.querySelector('.ab-hunk')?.innerText,left:document.querySelector('.side-progress p')?.innerText.replace(/\\s+/g,' '),next:document.querySelector('.ab-next')?.innerText,go:document.querySelector('.ab-go')?.innerText.replace(/\\s+/g,' '),scroll:Math.round(document.querySelector('.main .scroll')?.scrollTop??-1),toast:document.querySelector('.notice')?.innerText,focus:document.activeElement?.className||document.activeElement?.tagName})`) },
    async stop() { await coverage.save(); const gone = new Promise((r) => srv.once('close', r)); ws.close(); srv.kill(); await Promise.race([gone, wait(3000)]); ch.kill('SIGKILL'); live.delete(srv); live.delete(ch) },
  }
  await p.goto(); return p
}
