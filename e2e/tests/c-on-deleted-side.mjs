import assert from 'node:assert/strict'; import { start, open, boxes, boxOpen, inBox, leave, row, comments, done } from '../lib/writing-lib.mjs'
const p = await start({ name: 'e2e-c-deleted-side' }); await open(p, 'src/ui/useReview.ts'); await p.eval(`document.querySelector('.main .scroll').scrollTop = 0`)
for (const _ of [1, 2, 3, 4]) await p.key('p'); await p.key('n'); await p.key('c'); await p.until(inBox); const [[where]] = await boxes(p); assert.ok(!/old/.test(where), where)
await p.type('new code'); await p.key('Enter', { shift: true }); const [c] = await comments(p, 1); assert.equal(c.side, 'additions'); await p.shot('posted'); await done(p, assert)
