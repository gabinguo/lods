import { start, tok, text, open, on, answered } from '../lib/side-lib.mjs'; import assert from 'node:assert/strict'
const p = await start({ name: 'e2e-old-side-lookup-dead' }); await open(p, 'useReview.ts')
await on(p, '.main', 57, 'setLoadingDiff', 'deletions', { meta: true }); await p.until(`document.querySelector('.notice')`, 15000)
assert.match(await text(p, '.notice'), /this line was removed/); assert.equal(await text(p, '.ref-panel'), '')
await p.until(`!document.querySelector('.notice')`)
await on(p, '.main', 57, 'setLoadingDiff', 'deletions', { button: 'right' }); await p.clickText('Go to definition'); await p.until(`document.querySelector('.notice')`)
assert.match(await text(p, '.notice'), /this line was removed/)
await on(p, '.main', 55, 'useCallback', 'deletions', { meta: true }); await p.until(`/of useCallback/.test(document.querySelector('.ref-title')?.innerText)`, 40000)
assert.deepEqual(p.errors, []); await p.stop()
