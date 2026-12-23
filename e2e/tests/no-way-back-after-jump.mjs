import { start } from '../rig.mjs'; import { kit } from '../lib/place-kit.mjs'; import assert from 'node:assert/strict'
const p = await start({ name: 'e2e-way-back' }); const k = kit(p)
for (const n of [60, 200]) await p.api('/api/comments', 'POST', { filePath: 'src/git.ts', side: 'additions', lineNumber: n, lineContent: '', body: 'look ' + n, status: 'open' })
await p.goto(); await k.open('README.md'); await k.settle(); for (let i = 0; i < 4; i++) await p.key('n'); await k.settle(); const y = await k.scroll(); const { hunk } = await p.state()
const back = async (what) => { await p.key('Backspace'); await k.file('README.md'); await p.wait(200); await k.settle(); assert.ok(Math.abs((await k.scroll()) - y) <= 2, what); assert.equal((await p.state()).hunk, hunk, what) }
// a walk over two comments of a file is one jump
await p.key(']'); await k.file('src/git.ts'); await k.settle(); await p.key(']'); await k.settle(); await back('after ]')
await k.open('src/types.ts'); await k.settle(); await back('after quick open')
// from another view
const c = (await p.api('/api/meta')).commits[0]
await p.api('/api/comments', 'POST', { filePath: 'src/git.ts', side: 'deletions', lineNumber: 5, lineContent: '', body: 'in a commit', status: 'open', commit: c.sha })
await k.command('show every comment'); await p.until(`document.querySelector('.app').innerText.includes('in a commit')`); await p.shot('list')
const at = await p.eval(`const e = [...document.querySelectorAll('.app *')].find((e) => !e.children.length && e.textContent.trim() === 'in a commit').getBoundingClientRect(); return [e.left + 9, e.top + 9]`); await p.click(at[0], at[1]); await p.until(`document.querySelector('.main .thread')?.innerText.includes('in a commit')`); await k.file('src/git.ts'); await k.settle(); await back('after a comment of another view'); await k.command('show the files'); await p.until(`document.querySelector('.pick-view')?.innerText.includes('All changes')`)
for (let i = 0; i < 6; i++) await p.key('Backspace'); await k.toast('/no jump to go back from/')
assert.deepEqual(p.errors, []); await p.stop()
