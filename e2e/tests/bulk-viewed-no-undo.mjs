import { start } from '../rig.mjs'; import { kit } from '../lib/place-kit.mjs'; import assert from 'node:assert/strict'
const p = await start({ name: 'e2e-bulk-viewed' }); const k = kit(p)
await k.open('README.md'); await k.settle(); await p.key('n'); await p.key('h'); await p.until(`document.querySelector('.hunk-progress')`); await p.key('/'); await p.type('src/ui/components'); await p.wait(200); const { left } = await p.state(); await p.key('Enter')
await p.key('P', { meta: true, shift: true }); await p.type('mark every'); await p.until(`/shown as viewed \\(\\d+\\)/.test(document.querySelector('dialog[open]').innerText)`); await p.shot('label'); await p.key('Enter')
await k.toast('/\\d+ files marked viewed: press z to undo/'); await p.shot('toast'); assert.notEqual((await p.state()).left, left); await p.key('z'); await p.wait(200); assert.equal((await p.state()).left, left)
// the whole review, finished by the command
await p.key('Escape'); await k.command('mark every'); await k.toast('/files (marked )?viewed/'); await p.until(`/Done/.test(document.querySelector('.side-progress').innerText)`); assert.match((await p.state()).toast, /press z to undo/)
await p.key('z'); await p.wait(200); assert.equal((await p.state()).left, left); await k.open('README.md'); assert.match(await p.eval(`document.querySelector('.hunk-progress').innerText`), /1 of/, 'the hunks ticked before are still ticked')
assert.deepEqual(p.errors, []); await p.stop()
