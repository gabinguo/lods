import { start } from '../rig.mjs'; import assert from 'node:assert/strict'
const p = await start({ name: 'e2e-filter-enter-opens' })
const file = (n) => p.until(`document.querySelector('.main .file')?.id.endsWith('${n}')`)
// the field has the keys as soon as / is handled: a letter typed right after it is not a shortcut
assert.equal(await p.eval(`document.body.dispatchEvent(new KeyboardEvent('keydown', { key: '/', bubbles: true, cancelable: true })); for (let i = 0; i < 20; i++) await null; return document.activeElement.className`), 'file-filter'); await p.key('Escape'); await p.until(`!document.querySelector('.file-filter')`)
await p.key('/'); await p.type('comment'); await file('CommentBox.tsx'); await p.key('ArrowDown'); await file('CommentMenu.tsx'); assert.equal((await p.state()).focus, 'file-filter')
await p.key('ArrowUp'); await file('CommentBox.tsx'); await p.key('Enter'); assert.notEqual((await p.state()).focus, 'file-filter'); await p.key('Escape'); await p.until(`!document.querySelector('.file-filter')`)
await p.wait(200); assert.match((await p.state()).file, /CommentBox/, 'Enter keeps the file found')
await p.key('/'); await p.type('zzzz'); await p.key('Enter'); assert.equal((await p.state()).focus, 'file-filter'); await p.key('Escape'); await file('CommentBox.tsx')
await p.key('/'); await p.type('palette'); await file('Palette.tsx'); await p.key('Escape'); await file('CommentBox.tsx')
assert.deepEqual(p.errors, []); await p.stop()
