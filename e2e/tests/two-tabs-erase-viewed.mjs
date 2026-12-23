import { start } from '../rig.mjs'; import assert from 'node:assert/strict'
const p = await start({ name: 'e2e-two-tabs-erase-viewed' })
const left = () => p.eval(`+document.querySelector('.side-progress strong').innerText`)
const total = await left()
await p.key('v'); await p.until(`+document.querySelector('.side-progress strong').innerText === ${total - 1}`)
let stored; for (let i = 0; i < 100 && !stored?.length; i++) { await p.wait(30); stored = Object.values(await p.api('/api/viewed'))[0] }
const key = Object.keys(await p.api('/api/viewed'))[0]
// another tab ticks the file after next: this page has not heard of it
const names = await p.eval(`[...document.querySelectorAll('.side-files li.file-row')].map((r) => r.title)`)
const other = names[3]; const patch = (await p.api('/api/diff?commit=all')).patch
const ids = new RegExp(`^diff --git a/.* b/${other.replace(/[.]/g, '\\.')}\\n(?:.*\\n){0,3}?index (\\w+)\\.\\.(\\w+)`, 'm').exec(patch)
await p.api('/api/viewed', 'PUT', { view: key, files: [...stored, `${other}:${ids[1]}:${ids[2]}`] })
await p.key('v')
await p.until(`+document.querySelector('.side-progress strong').innerText === ${total - 3}`)
assert.equal((await p.api('/api/viewed'))[key].length, 3, "the other tab's tick is still stored")
// and a tab coming back into view reads what was ticked elsewhere
await p.api('/api/viewed', 'PUT', { view: key, files: [] })
await p.eval(`document.dispatchEvent(new Event('visibilitychange')), 1`)
await p.until(`+document.querySelector('.side-progress strong').innerText === ${total}`)
assert.deepEqual(p.errors, []); await p.stop()
