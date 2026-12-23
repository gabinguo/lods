import { start } from '../rig.mjs'; import { kit } from '../lib/place-kit.mjs'; import assert from 'node:assert/strict'
import { renameSync, writeFileSync } from 'node:fs'
const p = await start({ name: 'e2e-gone-returns' }); const k = kit(p); const at = p.cwd + '/aaa.txt'; writeFileSync(at, 'one\ntwo\n'); await p.until(`document.querySelector('.file-row[title="aaa.txt"]')`); await p.click('.file-row[title="aaa.txt"]'); await k.file('aaa.txt').catch(() => {})
await p.until(`document.querySelector('.main .file')?.id === 'file-aaa.txt'`); await p.key('c'); await p.until(`document.activeElement.tagName === 'TEXTAREA'`); await p.type('this is '); const { left } = await p.state()
renameSync(at, p.cwd + '/../kept'); await p.until(`document.querySelector('.gone textarea') === document.activeElement`); await p.type('really ')
// back, as after git stash and pop: the next letters go on in the box, not to the review
renameSync(p.cwd + '/../kept', at); let typed = ''; for (const t = Date.now(); Date.now() - t < 15000 && !(await p.eval(`!!document.querySelector('.main .comment-box')`)); ) { await p.key('v'); typed += 'v' }
for (const c of 'very') await p.key(c); await p.until(`document.querySelector('.main .comment-box textarea')?.value === 'this is really ${typed}very'`); assert.equal((await p.state()).left, left); assert.deepEqual(p.errors, []); await p.stop()
