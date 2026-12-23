import { start } from '../rig.mjs'; import { kit } from '../lib/place-kit.mjs'; import assert from 'node:assert/strict'
const p = await start({ name: 'e2e-unview-hunks' }); const k = kit(p); const ring = `document.querySelector('.hunk-progress')?.innerText ?? ''`
const again = async () => { await p.until(`!document.querySelector('.main .file')?.id.endsWith('README.md')`); await p.clickText('README.md', '.file-row'); await k.file('README.md'); await p.key('v'); await p.until(`!document.querySelector('.ab-viewed')`) }
await k.open('README.md'); await k.settle(); await p.key('h'); await p.until(`/^1 of/.test(${ring})`); await p.key('h'); await p.until(`/^2 of/.test(${ring})`); await p.key('v'); await again(); await p.until(`/^2 of/.test(${ring})`)
// ticked to the end one by one, there is nothing to go back to
for (let i = 0; i < 20 && (await p.state()).file === 'README.md'; i++) await p.key('h'); await again(); assert.equal(await p.eval(ring), '')
assert.deepEqual(p.errors, []); await p.stop()
