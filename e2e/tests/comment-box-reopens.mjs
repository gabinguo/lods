import assert from 'node:assert/strict'; import { start, open, boxes, boxOpen, inBox, leave, row, comments, done } from '../lib/writing-lib.mjs'
import { readFileSync, writeFileSync } from 'node:fs'
const p = await start({ name: 'e2e-comment-box-reopens' }); const edit = (f, fn) => { const at = p.cwd + '/' + f; writeFileSync(at, fn(readFileSync(at, 'utf8'))) }
// a posted comment leaves nothing to run again when its file changes
await open(p, 'src/ui/api.ts'); await p.key('n'); await p.key('c'); await boxOpen(p, 'lines'); await p.type('posted'); await p.key('Enter', { shift: true }); await comments(p, 1)
await p.until(`document.querySelector('.thread .body')`); edit('src/ui/api.ts', (t) => t + '// tail\n'); await p.until(`document.querySelector('.main diffs-container')?.shadowRoot.textContent.includes('// tail')`)
await p.wait(600); assert.deepEqual(await boxes(p), []); assert.ok(!(await p.eval(inBox)))
// a box being typed in goes down with its code, keeps the caret, and misses no key
await open(p, 'src/git.ts'); const [x, y] = await row(p, 5); await p.click(x + 90, y); await p.key('c'); await boxOpen(p, 'line 5'); const code = await p.eval(`document.querySelector('.main diffs-container').shadowRoot.querySelector('[data-additions] [data-line="5"]').innerText.trim()`)
await p.type('about this block'); for (let i = 0; i < 6; i++) await p.key('ArrowLeft')
edit('src/git.ts', (t) => '// 1\n// 2\n// 3\n' + t)
let typed = ''; const t0 = Date.now(); while (Date.now() - t0 < 15000 && !(await boxes(p))[0]?.[0].includes('line 8')) { await p.key('x'); typed += 'x' }
await p.key('y'); typed += 'y'; await boxOpen(p, 'line 8'); const [[, text]] = await boxes(p); assert.equal(text, 'about this' + typed + ' block', 'typed on in the middle, through the change')
await p.key('Enter', { shift: true }); const c = (await comments(p, 2))[1]; assert.equal(c.lineNumber, 8); assert.equal(c.lineContent.trim(), code)
// nor when the view changes and comes back
for (const i of [2, 0]) { await p.click('.pick-view'); await p.until(`document.querySelectorAll('.dropdown [role="menuitemradio"]').length > 2`); await p.eval(`(document.querySelectorAll('.dropdown [role="menuitemradio"]')[${i}].click(), 1)`); await p.until(`!document.querySelector('.dropdown') && document.querySelector('.main .file')`); if (await p.eval(`[...document.querySelectorAll('.file-row')].some((e) => e.title === 'src/git.ts')`)) await open(p, 'src/git.ts'); assert.deepEqual(await boxes(p), []) }
await p.wait(200); assert.deepEqual(await boxes(p), []); await done(p, assert)
