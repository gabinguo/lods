import { start } from '../rig.mjs'; import { kit } from '../lib/place-kit.mjs'; import assert from 'node:assert/strict'
const p = await start({ name: 'e2e-reload-place' }); const k = kit(p)
await k.open('README.md'); await k.settle(); for (let i = 0; i < 4; i++) await p.key('n'); await k.settle(); const y = await k.scroll(); const { hunk } = await p.state(); assert.ok(y > 300)
await p.goto(); await k.file('README.md'); await p.wait(300); await k.settle(); assert.ok(Math.abs((await k.scroll()) - y) <= 2, `${y}, now ${await k.scroll()}`); assert.equal((await p.state()).hunk, hunk)
// inside a commit too
const c = (await p.api('/api/meta')).commits[0]; await k.view(c.short); await p.key('j'); await k.settle(); const { file } = await p.state()
await p.goto(); await k.file(file); assert.ok(await p.eval(`document.querySelector('.pick-view').innerText.includes('${c.short}')`), 'the commit view')
// a commit that is no longer there: the whole change
await p.eval(`addEventListener('pagehide', () => sessionStorage.setItem('lods:page', JSON.stringify({ view: 'deadbeef00', path: 'src/git.ts', place: null }))); return 0`)
await p.goto(); await p.until(`document.querySelector('.pick-view')?.innerText.includes('All changes') && document.querySelector('.main .file')`)
assert.deepEqual(p.errors, []); await p.stop()
