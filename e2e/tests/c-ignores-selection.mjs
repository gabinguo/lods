import assert from 'node:assert/strict'; import { start, open, boxes, boxOpen, inBox, leave, row, comments, done } from '../lib/writing-lib.mjs'
const p = await start({ name: 'e2e-c-ignores-selection' }); await open(p, 'src/ui/api.ts'); const [a, b] = [await row(p, 19), await row(p, 21)]
await p.drag(a[0] + 40, a[1], b[0] + 120, b[1]); await p.key('c'); await boxOpen(p, 'lines 19–21'); await p.key('Escape')
await p.click(a[0] + 90, a[1]); await p.key('c'); await boxOpen(p, 'line 19'); await p.key('Escape')
// n moves on: what was selected before is not what is meant
await p.drag(a[0] + 40, a[1], a[0] + 90, a[1]); await p.key('p'); await p.key('n'); await p.key('p'); await p.key('c'); await p.until(inBox); assert.ok(!/line 19$/.test((await boxes(p))[0][0]), 'the change, not the old selection')
await done(p, assert)
