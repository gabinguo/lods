import { start } from '../rig.mjs'; import { kit } from '../lib/place-kit.mjs'; import assert from 'node:assert/strict'
const p = await start({ name: 'e2e-find-leaves' }); const k = kit(p); const { file } = await p.state(); const find = `document.querySelector('.find')`; const whole = `document.querySelector('.main .file').hasAttribute('data-whole')`
await p.key('f', { meta: true }); await p.until(find); await p.type('e'); await p.key('j'); await p.click('.file-row:not(.active)'); await p.until(`!${find}`); await p.click(`.file-row[title="${file}"]`); await p.until(`document.querySelector('.main .file')?.id === 'file-${file}'`); await k.settle()
assert.equal(await p.eval(`!!${find}`), false, 'a bar left behind does not take the keys'); const { left } = await p.state(); await p.key('v'); await p.until(`document.querySelector('.side-progress p').innerText.replace(/\\s+/g, ' ') !== '${left}'`)
// a match between the hunks shows every line; closed on a match in a change, the page folds again
await k.open('src/git.ts'); await p.until(`document.querySelector('[aria-label^="Show every line"]')`); await k.settle(); await p.key('f', { meta: true }); await p.until(find); await p.type('const'); await p.until(whole); let n = 0
for (; n < 40; n++) { await p.wait(120); if (await p.eval(`const s = document.querySelector('.main diffs-container').shadowRoot; const r = [...CSS.highlights.get('lods-find-current') ?? []][0]; return !!r?.startContainer.parentElement.closest('[data-line-type^="change"]')`)) break; await p.key('Enter') }
assert.ok(n && n < 40); await p.key('Escape'); await p.until(`!${find} && !${whole}`); await k.settle(); await p.shot('folded')
// on one between them it stays, or the word looked for would go
await p.key('f', { meta: true }); await p.until(find); await p.type('const'); await p.until(whole); await p.key('Escape'); await p.until(`!${find}`); await p.wait(300); assert.ok(await p.eval(whole)); assert.deepEqual(p.errors, []); await p.stop()
