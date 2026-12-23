import { start, tok, text, open, on, answered } from '../lib/side-lib.mjs'; import assert from 'node:assert/strict'
const p = await start({ name: 'e2e-ask-swallows-keys' }); await answered(p, 'See `src/server.ts:120`.')
await p.key('v'); const a = (await p.state()).file; assert.equal(await p.eval(`document.querySelector('.ask-box textarea').value`), 'v', 'typed, not a shortcut')
await p.click('.ask-answer .code-link'); await p.until(`document.querySelector('.main .file')?.id === 'file-src/server.ts'`)
await p.key('v'); await p.until(`document.querySelector('.main .file')?.id !== 'file-src/server.ts'`, 4000)
assert.ok(await text(p, '.ask-answer'), 'the answer stays open'); await p.key('i'); await p.until(`document.activeElement.tagName === 'TEXTAREA'`)
await p.key('Escape'); await p.until(`!document.querySelector('.ask-panel')`); assert.deepEqual(p.errors, []); await p.stop()
