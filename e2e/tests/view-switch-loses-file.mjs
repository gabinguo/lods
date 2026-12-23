import { start } from '../rig.mjs'; import { kit } from '../lib/place-kit.mjs'; import assert from 'node:assert/strict'
const p = await start({ name: 'e2e-view-switch' }); const k = kit(p); const c = (await p.api('/api/meta')).commits[0]
await k.open('src/ui/components/Thread.tsx'); await k.settle(); for (let i = 0; i < 3; i++) await p.key('n'); await k.settle(); const y = await k.scroll(); const { hunk } = await p.state()
await k.view(c.short); assert.ok(await p.eval(`document.querySelector('.pick-view').innerText.includes('${c.short}')`)); await p.key('j'); await k.settle(); const there = (await p.state()).file
await k.view('All changes'); await k.file('Thread.tsx'); await p.wait(200); await k.settle(); assert.ok(Math.abs((await k.scroll()) - y) <= 2, `${y}, now ${await k.scroll()}`); assert.equal((await p.state()).hunk, hunk)
await k.view(c.short); await k.file(there)
assert.deepEqual(p.errors, []); await p.stop()
