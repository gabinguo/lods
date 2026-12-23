import { start } from '../rig.mjs'; import assert from 'node:assert/strict'
const p = await start({ name: 'e2e-landing-at-file-end' })
const file = (n) => p.until(`document.querySelector('.main .file')?.id.endsWith('${n}')`)
const drawn = `document.querySelector('.main diffs-container')?.offsetHeight > 1000`
// opened from a lockfile, so this is the first code the page draws
const first = async (n) => { await p.key('P', { meta: true }); await p.until(`document.querySelector('dialog[open] input')`); await p.type(n); await p.wait(250); await p.key('Enter'); await file(n) }
await p.clickText('package-lock.json', '.file-row'); await p.goto(); await p.wait(700); await first('Sidebar.tsx'); await p.key('x'); await p.until(drawn); await p.wait(700)
let s = await p.state(); assert.equal(s.hunk, 'Hunk 1 of 9'); assert.ok(s.scroll < 100, `the file opens at its first change, not at ${s.scroll}`)
for (let i = 0; i < 2; i++) { await p.goto(); await p.wait(700); await first('CommentBox.tsx'); await p.until(drawn); await p.wait(700); s = await p.state(); assert.ok(s.scroll < 100, `first jump rests at ${s.scroll}`) }
// the whole-file diff arrives after the reading has started: the line stays where it is
await p.cdp('Page.addScriptToEvaluateOnNewDocument', { source: `const f = fetch; window.fetch = (u, o) => /file-versions/.test(String(u)) ? new Promise((r) => { (window.__go ??= []).push(() => r(f(u, o))) }) : f(u, o)` })
await p.goto(); await first('api.ts'); await p.until(`document.querySelector('.main diffs-container')?.offsetHeight > 900`); await p.wait(500); await p.key('n'); await p.wait(500)
const y = `Math.round([...document.querySelector('.main diffs-container').shadowRoot.querySelectorAll('[data-line-type^="change"][data-column-number]')].at(-1).getBoundingClientRect().top)`
const was = await p.eval(y); assert.ok((await p.state()).scroll > 300)
await p.eval('window.__go.forEach((g) => g()), 0'); await p.until(`document.querySelector('[aria-label^="Show every line"]')`); await p.until(`document.querySelector('.main .scroll').scrollTop > 300`); await p.wait(500)
assert.ok(Math.abs((await p.eval(y)) - was) < 3, 'and does not fall back to the top')
assert.deepEqual(p.errors, []); await p.stop()
