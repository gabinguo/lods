import assert from 'node:assert/strict'; import { start, open, boxes, row, comments, done } from '../lib/writing-lib.mjs'
// a comment typed and sent before its box is drawn is posted, not given a line break
const p = await start({ name: 'e2e-sent-before-box-drawn' }); await open(p, 'src/git.ts'); const [x, y] = await row(p, 5); await p.click(x + 90, y)
await p.eval(`for (const [key, shiftKey] of [['c'], ['h'], ['i'], ['Enter', true]]) document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key, shiftKey, bubbles: true, cancelable: true })); return 1`)
const [c] = await comments(p, 1); assert.deepEqual([c?.body, c?.lineNumber], ['hi', 5]); await p.until(`document.querySelector('.thread .body')`); assert.deepEqual(await boxes(p), [])
// with nothing typed there is nothing to send: the box opens and waits
await p.click(x + 90, y); await p.eval(`for (const [key, shiftKey] of [['c'], ['Enter', true]]) document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key, shiftKey, bubbles: true, cancelable: true })); return 1`)
await p.until(`document.activeElement?.closest('.comment-box')`); assert.equal((await boxes(p))[0][1], ''); assert.equal((await p.api('/api/comments')).length, 1); await done(p, assert)
