import { start } from '../rig.mjs'; import { kit } from '../lib/place-kit.mjs'; import assert from 'node:assert/strict'
const p = await start({ name: 'e2e-undo-viewed' }); const k = kit(p); const left = async () => (await p.state()).left
await k.open('README.md'); await k.settle(); const all = await left()
for (let i = 0; i < 3; i++) await p.key('n'); await p.key('h'); await p.until(`/1 of/.test(document.querySelector('.hunk-progress')?.innerText)`); await k.settle(); const y = await k.scroll(); const { hunk } = await p.state()
await p.key('v'); await p.until(`!document.querySelector('.main .file')?.id.endsWith('README.md')`); await p.key('v'); await p.wait(200); assert.notEqual(await left(), all)
await p.key('z'); await p.wait(200); await p.key('z', { meta: true }); await k.file('README.md'); await p.wait(200); await k.settle()
assert.equal(await left(), all, 'both files are back'); assert.ok(Math.abs((await k.scroll()) - y) <= 2, `${y}, now ${await k.scroll()}`); assert.equal((await p.state()).hunk, hunk); assert.match(await p.eval(`document.querySelector('.hunk-progress').innerText`), /1 of/)
await p.key('z'); await p.until(`!document.querySelector('.hunk-progress')`); await p.key('z'); await k.toast('/nothing ticked/')
// the server heard of it too, and a comment being typed keeps its own undo
await p.goto(); await p.until(`document.querySelector('.side-progress')`); assert.equal(await left(), all)
await p.key('v'); await p.wait(200); const less = await left(); await p.key('n'); await p.key('c'); await p.until(`document.activeElement.tagName === 'TEXTAREA'`); await p.key('z', { meta: true }); await p.key('z'); await p.wait(200); assert.equal(await left(), less)
assert.deepEqual(p.errors, []); await p.stop()
