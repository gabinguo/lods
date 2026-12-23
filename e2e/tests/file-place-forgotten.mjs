import { start } from '../rig.mjs'; import { kit } from '../lib/place-kit.mjs'; import assert from 'node:assert/strict'
const p = await start({ name: 'e2e-file-place' }); const k = kit(p)
await k.open('README.md'); await k.settle(); for (let i = 0; i < 4; i++) await p.key('n'); await k.settle(); const { hunk } = await p.state(); assert.doesNotMatch(hunk, /Hunk 1 /); const y = await k.scroll(); assert.ok(y > 300)
const back = async (what) => { await k.file('README.md'); await p.wait(200); await k.settle(); assert.ok(Math.abs((await k.scroll()) - y) <= 2, `${what}: ${y}, now ${await k.scroll()}`); assert.equal((await p.state()).hunk, hunk, what) }
await p.key('k'); await p.until(`!document.querySelector('.main .file')?.id.endsWith('README.md')`); await p.key('j'); await back('k then j')
await p.key('j'); await k.open('README.md'); await back('quick open')
await p.key('j'); await p.clickText('README.md', '.file-row'); await back('the side bar')
// one already viewed is read again from its first change
await p.key('v'); await p.until(`!document.querySelector('.main .file')?.id.endsWith('README.md')`); await p.clickText('README.md', '.file-row'); await k.file('README.md'); await k.hunk(1)
assert.deepEqual(p.errors, []); await p.stop()
