import { start } from '../rig.mjs'; import { kit } from '../lib/place-kit.mjs'; import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'; import { renameSync, rmSync, writeFileSync } from 'node:fs'
const p = await start({ name: 'e2e-open-file-leaves' }); const k = kit(p); const text = Array.from({ length: 30 }, (_, i) => `line ${i}`).join('\n') + '\n'
const make = async (n) => { writeFileSync(p.cwd + '/' + n, text); await p.until(`document.querySelector('.file-row[title="${n}"]')`); await k.open(n); await k.settle() }
const write = async (s) => { await p.key('c'); await p.until(`document.activeElement.tagName === 'TEXTAREA'`); await p.type(s) }
// removed while a comment is being written: the words go on into the same text
await make('aaa.txt'); await write('this breaks '); rmSync(p.cwd + '/aaa.txt'); await p.until(`document.querySelector('.gone textarea')`); const { left } = await p.state()
for (const c of 'and v') await p.key(c); await p.shot('gone'); assert.equal(await p.eval(`document.querySelector('.gone textarea').value`), 'this breaks and v'); assert.equal((await p.state()).left, left)
await p.clickText('Copy', '.gone button'); await k.toast('/copied what you wrote/'); assert.equal(await p.eval(`navigator.clipboard.readText()`), 'this breaks and v')
// back on disk, the box opens with it
writeFileSync(p.cwd + '/aaa.txt', text); await p.until(`document.querySelector('.main .comment-box textarea')?.value === 'this breaks and v'`)
// renamed: the box goes with the file
renameSync(p.cwd + '/aaa.txt', p.cwd + '/bbb.txt'); await k.file('bbb.txt'); await p.until(`document.querySelector('.main .comment-box textarea')?.value === 'this breaks and v'`); await k.toast('/aaa.txt is now bbb.txt/')
rmSync(p.cwd + '/bbb.txt'); await p.until(`document.querySelector('.gone')`); await p.clickText('Discard', '.gone button'); await p.until(`document.querySelector('.main .file')`); assert.equal(await p.eval(`Object.keys(sessionStorage).filter(k => /bbb|aaa/.test(k)).length`), 0)
// with nothing written the review goes on from there, not from the top
const rows = await p.eval(`[...document.querySelectorAll('.file-row')].map(e => e.title)`); const i = rows.indexOf('src/ui/useStored.ts'); assert.ok(i > 1); await k.open(rows[i]); await k.settle()
execFileSync('git', ['checkout', 'HEAD~4', '--', rows[i]], { cwd: p.cwd, stdio: 'ignore' }); await k.toast('/useStored.ts is no longer in the change/'); await p.shot('toast'); assert.equal((await p.state()).file, rows[i + 1])
assert.deepEqual(p.errors, []); await p.stop()
