import { start, tok, text, open, on, answered } from '../lib/side-lib.mjs'; import assert from 'node:assert/strict'
const p = await start({ name: 'e2e-ask-project-file-links' }); await answered(p, 'See `tsconfig.json:5`, `tsconfig.json:2`, `src/server.ts:12` and `src/nope.ts:4`.')
await p.until(`document.querySelectorAll('.ask-answer .code-link').length === 3`, 4000); await p.clickText('tsconfig.json:5', '.code-link')
await p.until(`/tsconfig.json:5$/.test(document.querySelector('.ref-path')?.innerText)`); await p.shot('both'); await p.clickText('tsconfig.json:2', '.code-link'); await p.until(`/tsconfig.json:2$/.test(document.querySelector('.ref-path')?.innerText)`)
assert.equal(await p.eval(`document.querySelector('[aria-label^="Back"]')`), null, 'another line of the same file is not another step'); assert.ok(await text(p, '.ask-answer'))
assert.deepEqual(p.errors, []); await p.stop()
