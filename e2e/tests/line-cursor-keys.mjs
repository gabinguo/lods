import assert from 'node:assert/strict'; import { start, open, boxes, boxOpen, inBox, leave, row, comments, done } from '../lib/writing-lib.mjs'
const p = await start({ name: 'e2e-line-cursor-keys' }); await open(p, 'src/ui/icons.ts'); const top = `document.querySelector('.main .scroll').scrollTop`
for (let i = 0; i < 59; i++) await p.key('ArrowDown'); assert.ok((await p.eval(top)) > 300, 'the page follows'); await p.shot('at60')
await p.key('c'); await boxOpen(p, 'line 60'); await p.key('Escape')
for (let i = 0; i < 3; i++) await p.key('ArrowDown', { shift: true }); await p.shot('range'); await p.key('c'); await boxOpen(p, 'lines 60–63'); await p.key('Escape')
await p.key('ArrowUp'); await p.key('c'); await boxOpen(p, 'line 62'); await p.key('Escape')
// n and p go on from the line, and a side bar row keeps its own arrows
await open(p, 'src/ui/api.ts'); for (let i = 0; i < 5; i++) await p.key('ArrowDown'); await p.key('p'); await p.key('c'); await boxOpen(p, 'lines 11–33'); await p.key('Escape')
const file = (await p.state()).file; await p.eval(`(document.querySelector('.file-row[tabindex="0"]').focus(), 1)`); await p.key('ArrowDown'); assert.equal((await p.state()).file, file); assert.ok(await p.eval(`document.activeElement.matches('.file-row')`)); await done(p, assert)
