import { start } from '../rig.mjs'; import assert from 'node:assert/strict'
const p = await start({ name: 'e2e-h-one-hunk-file' })
const file = (n) => p.until(`document.querySelector('.main .file')?.id.endsWith('${n}')`)
const open = async (n) => { await p.key('P', { meta: true }); await p.until(`document.querySelector('dialog[open] input')`); await p.type(n); await p.until(`document.querySelector('dialog[open]').innerText.includes('${n}')`); await p.key('Enter'); await file(n); await p.until(`document.querySelector('.main diffs-container')?.offsetHeight > 100`) }
await open('vite.config.ts'); await p.until(`document.querySelector('.ab-hunk').innerText === 'Hunk 1 of 1'`); const a = await p.state()
await p.key('h'); await p.until(`!document.querySelector('.main .file').id.endsWith('vite.config.ts')`); const b = await p.state(); assert.notEqual(b.left, a.left)
// on one already viewed h moves on and leaves the tick
await p.clickText('vite.config.ts', '.file-row'); await file('vite.config.ts'); await p.until(`document.querySelector('.ab-hunk').innerText === 'Hunk 1 of 1'`); await p.key('h'); await p.until(`!document.querySelector('.main .file').id.endsWith('vite.config.ts')`); assert.equal((await p.state()).left, b.left)
assert.deepEqual(p.errors, []); await p.stop()
