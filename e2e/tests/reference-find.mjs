import { start, tok, text, open, on, answered } from '../lib/side-lib.mjs'; import assert from 'node:assert/strict'
const p = await start({ name: 'e2e-reference-find' }); await open(p, 'useReview.ts'); await open(p, 'useBlame', '.ref')
await p.key('f', { meta: true }); await p.until(`document.querySelector('.find input')`); await p.type('useEffect')
await p.until(`/^1 of 2$/.test(document.querySelector('.ref-panel > .find .find-count')?.innerText)`, 4000); await p.key('Enter'); await p.until(`/^2 of 2$/.test(document.querySelector('.find-count').innerText)`)
assert.ok(await p.eval(`[...CSS.highlights.get('lods-find-current')].length === 1 && [...CSS.highlights.get('lods-find-current')][0].startContainer.getRootNode().host.closest('.ref-panel') !== null`)); await p.shot('find')
await p.key('Escape'); await p.until(`!document.querySelector('.find')`); assert.ok(await text(p, '.ref-panel'), 'Escape closes find only')
// a press in the diff takes the key back
await p.click(...(await on(p, '.main', 29, 'forget'))); await p.key('f', { meta: true }); await p.until(`document.querySelector('.main > .find')`); await p.key('Escape')
await p.click('.ref-path'); await p.key('f', { meta: true }); await p.until(`document.querySelector('.ref-panel > .find')`)
assert.deepEqual(p.errors, []); await p.stop()
