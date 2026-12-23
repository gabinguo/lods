import { start, tok, text, open, on, answered } from '../lib/side-lib.mjs'; import assert from 'node:assert/strict'
const p = await start({ name: 'e2e-lookup-wrong-in-commit-view' })
await p.clickText('All changes'); await p.clickText('feat: group comments'); await p.until(`document.querySelector('.main .file')`); await open(p, 'src/server.ts')
await on(p, '.main', 33, 'createApp', 'additions', { meta: true }); await p.until(`document.querySelector('.ref-path, .notice')`, 40000)
assert.match(await text(p, '.ref-title'), /of createApp/); await p.until(`document.querySelector('.ref-panel diffs-container')?.shadowRoot.querySelector('[data-line]')`)
const shown = await p.eval(`const n=/:(\\d+)$/.exec(document.querySelector('.ref-path').innerText)[1]; return document.querySelector('.ref-panel diffs-container').shadowRoot.querySelector('[data-line="'+n+'"]').innerText`)
assert.match(shown, /createApp/, 'the panel shows the symbol that was clicked, not what now sits on that line number')
// from the panel to the commit's own numbering of the same line
await p.click('[aria-label="Open in the diff"]'); await p.until(`document.querySelector('.main diffs-container').shadowRoot.querySelector('style[data-lods-cursor]')?.textContent`)
const n = await p.eval(`/"(\\d+)"/.exec(document.querySelector('.main diffs-container').shadowRoot.querySelector('style[data-lods-cursor]').textContent)[1]`)
await p.until(`/createApp/.test(document.querySelector('.main diffs-container').shadowRoot.querySelector('[data-line="${n}"]')?.innerText)`)
assert.deepEqual(p.errors, []); await p.stop()
