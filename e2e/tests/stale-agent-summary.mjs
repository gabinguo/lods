import { start } from '../rig.mjs'; import assert from 'node:assert/strict'
const p = await start({ name: 'e2e-stale-summary' }); const says = (re) => p.until(`${re}.test(document.querySelector('.notice')?.innerText)`)
await p.api('/api/comments', 'POST', { filePath: 'vite.config.ts', side: 'additions', lineNumber: 6, lineContent: '', body: 'fix it', status: 'open' })
await p.until(`/1 comment/.test(document.querySelector('.side-switch').innerText)`)
const write = async (t) => { await p.click('.rb-finish'); await p.click('.fp-summary textarea'); await p.type(t); await p.key('Escape') }
const palette = async (t) => { await p.key('P', { meta: true, shift: true }); await p.type(t); await p.key('Enter') }
const clip = () => p.eval(`navigator.clipboard.readText()`)
// written but never copied: marking a round keeps it, and the palette says it is there
await write('FIRST'); await palette('Mark a review'); await says('/round 1 marked/')
await palette('Copy unres'); await says('/copied 1 comment and the summary/'); assert.match(await clip(), /FIRST/)
// handed over: the next round starts without it
await p.click('.rb-finish'); await p.clickText('and the summary'); await says('/round 1/')
await palette('Copy unres'); await says('/copied 1 comment for/'); assert.doesNotMatch(await clip(), /FIRST/)
await p.click('.rb-finish'); assert.equal(await p.eval(`document.querySelector('.fp-summary textarea').value`), '')
assert.deepEqual(p.errors, []); await p.stop()
