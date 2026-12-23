import { start } from '../rig.mjs'; import assert from 'node:assert/strict'
const p = await start({ name: 'e2e-page-turn-not-announced' })
const at = `({ title: document.title, label: document.activeElement.getAttribute('aria-label'), head: document.querySelector('[role=heading][aria-level="1"]')?.innerText })`
await p.clickText('git.ts', '.file-row'); await p.until(`document.title.startsWith('git.ts')`); const a = await p.eval(at); assert.match(a.title, /^git.ts · \d+ left · lods$/); assert.equal(a.label, 'src/git.ts'); assert.match(a.head, /git.ts/)
await p.key('v'); await p.until(`document.activeElement.getAttribute('aria-label') === 'src/langWorker.ts'`); assert.match((await p.eval(at)).title, /^langWorker.ts/)
assert.deepEqual(p.errors, []); await p.stop()
