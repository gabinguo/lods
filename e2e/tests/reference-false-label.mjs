import { start, tok, text, open, on, answered } from '../lib/side-lib.mjs'; import assert from 'node:assert/strict'
const p = await start({ name: 'e2e-reference-false-label' }); await open(p, 'useReview.ts')
await on(p, '.main', 29, 'forget', 'additions', { meta: true }); await p.until(`document.querySelector('.ref-path, .notice')`, 40000); if (!(await text(p, '.ref-path'))) throw new Error(await text(p, '.notice'))
assert.match(await text(p, '.ref-note'), /changed in this review/); await p.shot('ref'); await p.click('[aria-label="Open in the diff"]')
await p.until(`document.querySelector('.main .file')?.id === 'file-src/ui/api.ts'`); await p.until(`/"29"/.test(document.querySelector('.main diffs-container').shadowRoot.querySelector('style[data-lods-cursor]')?.textContent)`)
await open(p, 'useBlame', '.ref'); assert.match(await text(p, '.ref-note'), /not part of this change/); assert.equal(await p.eval(`document.querySelector('[aria-label="Open in the diff"]')`), null)
assert.deepEqual(p.errors, []); await p.stop()
