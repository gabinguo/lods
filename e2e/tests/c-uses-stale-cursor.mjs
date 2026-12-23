import assert from 'node:assert/strict'; import { start, open, boxes, boxOpen, inBox, leave, row, comments, done } from '../lib/writing-lib.mjs'
const p = await start({ name: 'e2e-c-stale-cursor' }); await open(p, 'src/git.ts'); await p.key('n'); const top = `document.querySelector('.main .scroll').scrollTop`
await p.wheel(700, 500, 2500); await p.until(`${top} > 1500`); await p.wait(300); const at = await p.eval(top); await p.key('c'); await p.until(inBox); await p.wait(300)
assert.ok(Math.abs((await p.eval(top)) - at) < 900, 'the page stays about where it was'); assert.ok(await p.eval(`((r) => r.top > 0 && r.bottom < innerHeight)(document.activeElement.getBoundingClientRect())`)); await p.key('Escape')
// after ] too: c is about where the comment is
await p.api('/api/comments', 'POST', { filePath: 'README.md', side: 'additions', lineNumber: 59, body: 'x', commit: 'all', status: 'open' }); await p.goto(); await open(p, 'README.md'); await p.until(`document.querySelector('.comment-nav')`)
for (let i = 0; i < 3; i++) await p.key('n'); await p.key(']'); await p.until(`${top} < 200`); await p.wait(300); await p.key('c'); await p.until(inBox); assert.ok(Number(/(\d+)$/.exec((await boxes(p))[0][0])[1]) < 70, (await boxes(p))[0][0]); await done(p, assert)
