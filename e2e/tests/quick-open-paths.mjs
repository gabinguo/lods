import { start } from '../rig.mjs'; import assert from 'node:assert/strict'
// quick open takes a path, or path:line, the way a terminal prints it, and lists the review first
const p = await start({ name: 'e2e-quick-open-paths' })
const ask = async (q) => { await p.key('P', { meta: true }); await p.until(`document.querySelector('.pal-panel input')`); await p.type(q); await p.wait(120); return p.eval(`[...document.querySelectorAll('.pal-row')].slice(0, 3).map((r) => (r.querySelector('.pal-dir')?.innerText ?? '') + '/' + r.querySelector('.pal-name').innerText)`) }
for (const q of ['src/types.ts', '/some/where/src/types.ts', 'types.ts:3:1']) { assert.equal((await ask(q))[0], 'src/types.ts', q); await p.key('Escape'); await p.until(`!document.querySelector('.pal-panel input')`) }
// a line the diff shows folded away: the file opens whole, with the cursor on it
const file = (await p.eval(`fetch('/api/file?path=src/ui/api.ts').then((r) => r.json())`)).text.split('\n')
await ask('src/ui/api.ts:40'); await p.key('Enter')
await p.until(`document.querySelector('.main .file')?.id === 'file-src/ui/api.ts'`)
await p.eval(`window.row = () => [...document.querySelector('.main diffs-container').shadowRoot.querySelectorAll('[data-additions] [data-line="40"], [data-unified] [data-line="40"]')].find((r) => { const b = r.getBoundingClientRect(); return b.top > 40 && b.bottom < innerHeight }); return 0`)
await p.until('row()'); assert.equal((await p.eval('row().textContent')).trim(), file[39].trim())
// a file outside the review opens beside it, at the line
await ask('LICENSE:12'); await p.key('Enter'); await p.until(`/LICENSE:12/.test(document.querySelector('.ref-path')?.innerText)`)
await p.stop()
const b = await start({ name: 'e2e-quick-open-paths-big', repo: 'big', base: 'HEAD~1' })
await b.key('P', { meta: true }); await b.until(`document.querySelector('.pal-panel input')`); await b.type('mod12')
await b.until(`document.querySelectorAll('.pal-list [role=group]').length === 2`)
const groups = await b.eval(`[...document.querySelectorAll('.pal-list [role=group]')].map((g) => [g.getAttribute('aria-label'), [...g.querySelectorAll('.pal-dir')].map((d) => d.innerText)])`)
assert.equal(groups[0][0], 'In this review'); assert.ok(groups[0][1].slice(0, 24).every((d) => d.endsWith('/mod12')), 'every file of the folder leads')
await b.stop()
