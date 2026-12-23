import { start, tok, text, open, on, answered } from '../lib/side-lib.mjs'; import assert from 'node:assert/strict'
const p = await start({ name: 'e2e-ask-new-chat-no-undo' }); await p.key('i'); await p.type('one'); await p.key('Enter'); await p.until(`/riskiest/.test(document.querySelector('.ask-answer')?.innerText)`)
await p.click('[aria-label="Start a new conversation"]'); await p.until(`document.querySelector('.ask-empty')`); await p.shot('new'); await p.clickText('Bring back the last conversation')
assert.match(await text(p, '.ask-turn'), /riskiest/); assert.match(await text(p, '.ask-turn'), /Stopped/)
await p.click('[aria-label="Start a new conversation"]'); await p.type('two'); await p.key('Enter'); await p.until(`document.querySelector('.ask-turn')`); assert.doesNotMatch(await text(p, '.ask-panel'), /Bring back/)
assert.deepEqual(p.errors, []); await p.stop()
