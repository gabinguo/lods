import { start, tok, open, on } from '../lib/side-lib.mjs'; import { readFileSync } from 'node:fs'; import assert from 'node:assert/strict'
const p = await start({ name: 'e2e-symbols-in-panel' }); await open(p, 'src/ui/useStored.ts'); const line = readFileSync(p.cwd + '/src/ui/useStored.ts', 'utf8').split('\n').findIndex((l) => l.includes('.catch(saveFailed(')) + 1
await on(p, '.main', line, 'saveFailed', 'additions', { meta: true }); await p.until(`/saveFailed\\.ts/.test(document.querySelector('.ref-path')?.innerText)`, 30000); const ref = `document.querySelector('.ref-panel diffs-container')?.shadowRoot`; await p.until(`${ref}?.querySelector('[data-line]')`)
// a name followed inside the panel: on its own declaration that is who uses it
const l = await p.eval(`Number([...${ref}.querySelectorAll('[data-line]')].find((e) => /^const EVENT/.test(e.textContent))?.dataset.line)`); await on(p, '.ref-panel', l, 'EVENT', undefined, { meta: true }); await p.until(`/references of[\\s\\S]*EVENT/.test(document.querySelector('.ref-title')?.innerText)`, 30000)
assert.deepEqual(p.errors, []); await p.stop()
