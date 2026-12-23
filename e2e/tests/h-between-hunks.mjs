import { start, open } from '../lib/writing-lib.mjs'; import { kit } from '../lib/place-kit.mjs'; import assert from 'node:assert/strict'
const p = await start({ name: 'e2e-h-between-hunks' }); const k = kit(p); await open(p, 'src/server.ts'); const row = async () => `document.querySelector('.main diffs-container').shadowRoot.querySelector('[data-additions] [data-line="${await k.cursor()}"]')?.dataset.lineType ?? ''`
// r with no thread in view answers nothing
await p.key('r'); await k.toast(/press \] to go to a comment first/)
// the cursor stands on code between two changes: h takes the first unread change on screen
await p.click('[aria-label^="Show every line"]'); await p.until(`document.querySelector('[aria-label^="Show every line"][aria-pressed="true"], [aria-label^="Show only"]')`, 3000).catch(() => {}); await k.settle(); await p.key('n'); let plain = 0; for (let i = 0; i < 120 && plain < 8; i++) { await p.key('ArrowDown'); plain = (await p.eval(await row())).startsWith('context') ? plain + 1 : 0 } assert.equal(plain, 8)
await p.key('h'); await p.until(`/1 of/.test(document.querySelector('.hunk-progress')?.innerText)`)
assert.deepEqual(p.errors, []); await p.stop()
