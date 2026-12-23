import assert from 'node:assert/strict'; import { start, open, boxes, boxOpen, inBox, leave, row, comments, done } from '../lib/writing-lib.mjs'
const p = await start({ name: 'e2e-unsent-comment' }); await open(p, 'src/ui/api.ts'); await p.key('n'); await p.key('c'); await p.until(inBox); await p.type('unsent finding'); await p.click('.ab-go')
await p.until(`document.querySelector('.notice')?.innerText.includes('unsent comment in api.ts')`); await p.until(`document.querySelector('.file-row[title="src/ui/api.ts"] .row-unsent')`)
assert.equal(await p.eval(`document.querySelectorAll('.row-unsent').length`), 1); await p.goto(); await p.until(`document.querySelector('.row-unsent')`); await p.shot('row')
assert.ok(!(await p.eval(inBox))); await p.click('.rb-finish'); await p.until(`document.querySelector('.fp-unsent')`); assert.match(await p.eval(`document.querySelector('.fp-unsent').innerText`), /1 unsent comment/); await p.shot('finish')
await p.clickText('api.ts', '.fp-unsent button'); await p.until(`document.querySelector('.main .file')?.id === 'file-src/ui/api.ts' && ${inBox}`); assert.equal((await boxes(p))[0][1], 'unsent finding')
// coming back to the file by hand leaves the keys to the review
await leave(p); await p.key('k'); await p.until(`document.querySelector('.main .file')?.id !== 'file-src/ui/api.ts'`); await open(p, 'src/ui/api.ts'); await p.until(`document.querySelector('.comment-box')`); assert.ok(!(await p.eval(inBox)))
await p.click('.comment-box textarea'); await p.key('Enter', { shift: true }); await comments(p, 1); await p.until(`!document.querySelector('.row-unsent')`); await done(p, assert)
