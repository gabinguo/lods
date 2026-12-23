import { start, tok, text, open, on, answered } from '../lib/side-lib.mjs'; import assert from 'node:assert/strict'
const p = await start({ name: 'e2e-ask-link-into-fold' }); await answered(p, 'See `README.md:10`, `src/ui/App.tsx:700`, `README.md:9999`.')
const seen = (n) => p.until(`[...document.querySelector('.main diffs-container').shadowRoot.querySelectorAll('[data-line="${n}"]')].some(e=>e.getBoundingClientRect().height && e.getBoundingClientRect().top >= document.querySelector('.main .scroll').getBoundingClientRect().top && e.getBoundingClientRect().bottom <= document.querySelector('.main .scroll').getBoundingClientRect().bottom)`, 20000)
await p.clickText('README.md:10', '.code-link'); await p.until(`document.querySelector('.main .file')?.id === 'file-README.md'`); await seen(10); await p.wait(600); await seen(10); await p.shot('fold')
await p.clickText('App.tsx:700', '.code-link'); await p.until(`document.querySelector('.main .file')?.id === 'file-src/ui/App.tsx'`); await seen(700); await p.wait(600); await seen(700); await p.shot('deep')
await p.clickText('README.md:9999', '.code-link'); await p.until(`/no line 9999 of README.md in this diff/.test(document.body.innerText)`)
assert.deepEqual(p.errors, []); await p.stop()
