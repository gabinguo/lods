import { start, tok, text, open, on, answered } from '../lib/side-lib.mjs'; import assert from 'node:assert/strict'
const p = await start({ name: 'e2e-reference-wrap' }); await open(p, 'useReview.ts'); await open(p, 'useBlame', '.ref'); await p.key('w')
const flow = (s) => p.eval(`document.querySelector('${s} diffs-container').shadowRoot.querySelector('pre').dataset.overflow`)
await p.until(`document.querySelector('.main diffs-container').shadowRoot.querySelector('pre').dataset.overflow === 'wrap'`); await p.until(`document.querySelector('.ref-panel diffs-container').shadowRoot.querySelector('pre').dataset.overflow === 'wrap'`, 4000)
await p.key('w'); await p.until(`document.querySelector('.ref-panel diffs-container').shadowRoot.querySelector('pre').dataset.overflow === 'scroll'`); assert.equal(await flow('.main'), 'scroll')
assert.deepEqual(p.errors, []); await p.stop()
