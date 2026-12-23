import { start, tok, text, open, on, answered } from '../lib/side-lib.mjs'; import assert from 'node:assert/strict'
const p = await start({ name: 'e2e-ask-reload-loses-answer' }); await p.key('i'); await p.type('long question'); await p.key('Enter')
await p.until(`/riskiest/.test(document.querySelector('.ask-answer')?.innerText)`); await p.type('my follow-up'); await p.goto(); await p.key('i')
await p.until(`document.querySelector('.ask-turn')`); const t = await text(p, '.ask-turn')
assert.match(t, /riskiest/, 'what had arrived is kept'); assert.match(t, /Stopped/); assert.match(t, /Try again/)
assert.equal(await p.eval(`document.querySelector('.ask-box textarea').value`), 'my follow-up')
await p.clickText('Try again'); await p.until(`!document.querySelector('.ask-status') && /second point/.test(document.querySelector('.ask-answer')?.innerText)`); await p.goto(); await p.key('i')
await p.until(`document.querySelector('.ask-turn')`); assert.doesNotMatch(await text(p, '.ask-turn'), /Stopped/, 'a finished answer is not called stopped')
assert.deepEqual(p.errors, []); await p.stop()
