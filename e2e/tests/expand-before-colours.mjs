import { start } from '../rig.mjs'; import assert from 'node:assert/strict'
// every line of a file shown, and folded away again, while its colours are still on their way
const p = await start({ name: 'e2e-expand-before-colours' })
await p.cdp('Page.addScriptToEvaluateOnNewDocument', { source: `const Real = Worker; window.Worker = class extends Real { addEventListener(t, fn) { super.addEventListener(t, t !== 'message' ? fn : (e) => e.data.requestType !== 'diff' && fn(e)) } }` })
await p.goto(); const file = 'src/ui/components/CommentMenu.tsx'; const rows = `document.querySelector('.main diffs-container')?.shadowRoot`
await p.key('P', { meta: true }); await p.until(`document.querySelector('dialog[open] input')`); await p.type(file); await p.until(`document.querySelector('.pal-row')`); await p.key('Enter')
await p.until(`document.querySelector('.main .file')?.id === 'file-${file}' && ${rows}?.querySelector('[data-line]') && document.querySelector('[aria-label^="Show every line"]')`)
const folds = `${rows}.querySelectorAll('[data-separator]').length`
for (let i = 0; i < 3; i++) for (const y of [0, 300, 900]) {
  await p.eval(`document.querySelector('.main .scroll').scrollTop = ${y}; return 0`); await p.wait(120); await p.click('[aria-label^="Show every line"]'); await p.until(`document.querySelector('.main .file').hasAttribute('data-whole') && ${rows}.querySelector('[data-line]')`); await p.wait(120)
  await p.click('[aria-label^="Show only"]'); await p.until(`${folds} > 0`, 3000); await p.wait(120)
}
assert.deepEqual(p.errors.map((e) => e.slice(0, 120)), []); await p.stop()
