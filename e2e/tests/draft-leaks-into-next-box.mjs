import assert from 'node:assert/strict'; import { start, open, boxes, boxOpen, inBox, leave, row, comments, done } from '../lib/writing-lib.mjs'
const p = await start({ name: 'e2e-draft-leaks' }); await open(p, 'README.md')
await p.key('n'); await p.key('c'); await p.until(inBox); const [[first]] = await boxes(p); await p.type('ABOUT ONE'); await leave(p)
await p.key('n'); await p.key('n'); await p.key('c'); await p.until(`${inBox} && document.activeElement.value === ''`); await p.type('ABOUT TWO')
assert.deepEqual((await boxes(p)).map((b) => b[1]).sort(), ['ABOUT ONE', 'ABOUT TWO'], 'each keeps its own'); await p.shot('two')
await p.key('Enter', { shift: true }); const [c] = await comments(p, 1); assert.equal(c.body, 'ABOUT TWO')
await p.until(`document.querySelectorAll('.comment-box').length === 1`); assert.deepEqual(await boxes(p), [[first, 'ABOUT ONE']])
// one left empty goes when the next opens
await p.key('n'); await p.key('c'); await p.until(`${inBox} && document.activeElement.value === ''`); await leave(p); await p.key('n'); await p.key('c'); await p.wait(400); assert.equal((await boxes(p)).filter((b) => !b[1]).length, 1)
// a failed save brings the box back
await p.type('try me'); await p.cdp('Network.enable'); await p.cdp('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: -1, uploadThroughput: -1 }); await p.key('Enter', { shift: true })
await p.until(`document.querySelector('.notice')?.innerText.includes('kept in its box')`); assert.ok((await boxes(p)).some((b) => b[1] === 'try me')); await p.stop()
