import { start } from '../rig.mjs'; import assert from 'node:assert/strict'
const p = await start({ name: 'e2e-keys-act-behind-popovers' }); const a = await p.state()
for (const btn of ['.pick-view', '.rb-finish']) {
  await p.click(btn); await p.until(`document.querySelector('.dropdown')`); await p.key('v'); await p.key('j'); const b = await p.state(); assert.equal(b.file, a.file, btn); assert.equal(b.left, a.left)
  // Escape closes it from wherever the focus is
  await p.eval('document.activeElement.blur(), 0'); await p.key('Escape'); await p.until(`!document.querySelector('.dropdown')`)
}
await p.click('.rb-finish'); await p.key('m'); await p.until(`document.querySelector('.notice')?.innerText.includes('press m again')`); await p.key('Escape')
await p.key('v'); await p.until(`document.querySelector('.main .file').id !== 'file-${a.file}'`)
assert.deepEqual(p.errors, []); await p.stop()
