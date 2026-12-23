import { start } from '../rig.mjs'; import assert from 'node:assert/strict'
const p = await start({ name: 'e2e-round-feedback' }); const says = (re) => p.until(`${re}.test(document.querySelector('.notice')?.innerText)`)
await p.key('m'); await says('/press m again/'); await p.key('m'); await says('/^round 1 marked/')
await p.click('.rb-finish'); await p.clickText('Mark review round'); await says('/nothing changed since round 1/')
assert.equal((await p.api('/api/patchsets')).length, 1, 'no empty round')
await p.eval(`const f = window.fetch; window.fetch = (u, o) => (u === '/api/patchsets' ? Promise.reject(new Error('down')) : f(u, o)); return 1`)
await p.key('m'); await p.key('m'); await says('/Could not mark a review round/')
assert.deepEqual(p.errors, []); await p.stop()
