import { start } from '../rig.mjs'; import assert from 'node:assert/strict'
const p = await start({ name: 'e2e-cursor-marks-two-lines' })
const file = (n) => p.until(`document.querySelector('.main .file')?.id.endsWith('${n}')`)
const open = async (n) => { await p.key('P', { meta: true }); await p.until(`document.querySelector('dialog[open] input')`); await p.type(n); await p.until(`document.querySelector('dialog[open]').innerText.includes('${n}')`); await p.key('Enter'); await file(n); await p.until(`document.querySelector('.main diffs-container')?.offsetHeight > 100`) }
const marked = `((sr) => ((sel) => sel ? [...sr.querySelectorAll(sel)].map((e) => (e.closest('[data-deletions]') ? 'old ' : 'new ') + e.dataset.columnNumber) : [])(sr.querySelector('style[data-lods-cursor]')?.textContent.split(' { ')[0]))(document.querySelector('.main diffs-container').shadowRoot)`
await open('git.ts'); 
// a click in the moment the whole file replaces its hunks lands on rows that are going away
await p.until(`document.querySelector('[aria-label^="Show every line"]')`); await p.until(`${marked}.length`); assert.equal((await p.eval(marked)).length, 1, 'one line is marked, not the old line of the same number')
const box = (side) => p.eval(`const sr = document.querySelector('.main diffs-container').shadowRoot; const r = sr.querySelector('[data-${side}] [data-line][data-line-type^="context"]').getBoundingClientRect(); return [r.left + 60, r.top + 8]`)
for (const [side, word] of [['deletions', 'old'], ['additions', 'new']]) { await p.click(...(await box(side))); await p.until(`${marked}.length === 1 && ${marked}[0].startsWith('${word}')`) }
await p.key('s'); await p.until(`document.querySelector('.main diffs-container').shadowRoot.querySelector('[data-unified]')`); await p.until(`${marked}.length === 1`)
assert.deepEqual(p.errors, []); await p.stop()
