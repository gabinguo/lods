import { start } from '../rig.mjs'; import assert from 'node:assert/strict'
const p = await start({ name: 'e2e-base-loop' }); const a = await p.state()
assert.match(a.left, /left of/); await p.key('v'); await p.wait(400); const b = await p.state()
assert.notEqual(b.file, a.file, 'v turns the page'); await p.key('n'); await p.key('c'); await p.until(`document.querySelector('.comment-box textarea')`)
await p.type('hello'); await p.key('Enter', { shift: true }); await p.wait(500); const c = await p.api('/api/comments'); assert.equal(c.length, 1); assert.equal(c[0].body, 'hello')
assert.deepEqual(p.errors, []); await p.stop()
