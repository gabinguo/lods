import assert from 'node:assert/strict'; import { start, open, boxes, boxOpen, inBox, leave, row, comments, done } from '../lib/writing-lib.mjs'
const p = await start({ name: 'e2e-focus-lost' }); await open(p, 'README.md'); const top = `document.querySelector('.main .scroll').scrollTop`; const onThread = `document.activeElement?.matches('.thread[aria-label]')`
await p.key('n'); await p.key('c'); await p.until(inBox); await p.type('one'); await p.wait(200); const was = await p.eval(top); await p.key('Enter', { shift: true }); await p.until(onThread); assert.ok(Math.abs((await p.eval(top)) - was) < 3, 'without a scroll'); await p.shot('thread')
await p.key('r'); await p.until(inBox); await p.key('Escape'); await p.until(onThread); const file = (await p.state()).file
await p.key('i'); await p.until(`document.activeElement.matches('.ask-box textarea')`); await p.key('Escape'); await p.until(onThread)
await p.key('v'); await p.until(`document.querySelector('.main .file').id !== 'file-${file}'`); await done(p, assert)
