// what the comment boxes and the kept place do together
import assert from 'node:assert/strict'; import { execFileSync } from 'node:child_process'; import { readFileSync, rmSync, writeFileSync } from 'node:fs'
import { start } from '../rig.mjs'; import { kit } from '../lib/place-kit.mjs'
const p = await start({ name: 'e2e-writing-keeps-place' }); const k = kit(p); const f = 'src/ui/useFullDiffs.ts', F = p.cwd + '/' + f
const marks = () => p.eval(`[...(document.querySelector('.main diffs-container')?.shadowRoot.querySelector('style[data-lods-cursor]')?.textContent ?? '').matchAll(/number="(\\d+)"\\]\\[data-line-type="change-add/g)].map(m => +m[1])`)
const box = (t) => `[...document.querySelectorAll('.main .comment-box textarea')].some(e => e.value === ${JSON.stringify(t)})`
await k.open(f); await k.settle(); await p.key('n'); await k.settle()
await p.key('ArrowDown'); for (let i = 0; i < 2; i++) await p.key('ArrowDown', { shift: true }); const was = await marks(); assert.equal(was.length, 3)
// a range picked by hand moves with its lines when the file changes on disk
await k.edit(() => writeFileSync(F, '// one\n// two\n' + readFileSync(F, 'utf8'))); await k.settle(); assert.deepEqual(await marks(), was.map((n) => n + 2))
await p.key('c'); await p.until(`document.activeElement.tagName === 'TEXTAREA'`); await p.type('about these'); assert.match(await p.eval(`document.querySelector('.comment-box').innerText`), new RegExp(`${was[0] + 2}.${was[2] + 2}`))
// a jump back to the box from elsewhere is one to come back from, and is not taken for the walk of ]
await p.key('Escape'); await p.eval(`document.activeElement.blur(); return 1`); await k.open('src/server.ts'); await k.settle(); await p.key('n'); await p.key('n'); await k.settle(); const at = await k.scroll(), cur = await k.cursor()
if (await p.eval(`!document.querySelector('.row-unsent')`)) throw new Error('the box is gone')
await p.click('.rb-finish'); await p.until(`document.querySelector('.fp-unsent button')`); await p.click('.fp-unsent button'); await k.file(f); await p.until(`document.activeElement.value === 'about these'`)
await p.eval(`document.activeElement.blur(); return 1`); await p.key('Backspace'); await k.file('src/server.ts'); await k.settle(); assert.equal(await k.scroll(), at); assert.equal(await k.cursor(), cur)
// a box between the hunks is drawn after a reload on another file
await k.open(f); await k.settle(); await p.until(box('about these'))
await p.click('[aria-label^="Show every line"]'); await p.until(`document.querySelector('.main .file[data-whole], .main [data-whole]')`); await k.settle()
const gap = await p.eval(`const sr = document.querySelector('.main diffs-container').shadowRoot; const s = document.querySelector('.main .scroll').getBoundingClientRect(); for (const e of sr.querySelectorAll('[data-additions] [data-line][data-line-type="context-expanded"]')) { const b = e.getBoundingClientRect(); if (b.top > s.top + 60 && b.bottom < s.bottom) return [b.left + 150, b.top + 8, +e.dataset.line] } return null`)
assert.ok(gap, 'a line between the hunks'); await p.click(gap[0], gap[1]); await p.key('c'); await p.until(`document.activeElement.tagName === 'TEXTAREA'`); await p.type('in the gap'); await p.eval(`document.activeElement.blur(); return 1`)
await k.open('src/server.ts'); await k.settle(); await p.goto(); await k.file('src/server.ts'); await k.settle(); await k.open(f); await p.until(box('in the gap')); await k.settle()
await p.until(`[...document.querySelectorAll('.main .comment-box')].some(e => e.innerText.includes('line ${gap[2]}') && e.getBoundingClientRect().height)`)
// nothing on the page speaks for the line of a file that has gone
await k.open('src/ui/saveFailed.ts'); await k.settle(); await p.key('c'); await p.until(`document.activeElement.tagName === 'TEXTAREA'`); await p.type('mine'); await p.until(`document.querySelector('.ab-blame')`)
rmSync(p.cwd + '/src/ui/saveFailed.ts'); execFileSync('git', ['rm', '-q', '--cached', 'src/ui/saveFailed.ts'], { cwd: p.cwd }); await p.until(`document.querySelector('.gone textarea')`); assert.ok(!(await p.eval(`document.querySelector('.ab-blame')?.innerText`)))
await p.shot('end'); assert.deepEqual(p.errors, []); await p.stop()
