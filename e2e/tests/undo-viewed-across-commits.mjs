import { start } from '../rig.mjs'; import { kit } from '../lib/place-kit.mjs'; import assert from 'node:assert/strict'
// the last v of a commit goes on to the next one: z goes back to the commit it was pressed in
const p = await start({ name: 'e2e-undo-commits' }); const k = kit(p); const c = (await p.api('/api/meta')).commits[0]; const inC = `document.querySelector('.pick-view').innerText.includes('${c.short}')`
await k.view(c.short); let last; for (let i = 0; i < 80 && (await p.eval(inC)); i++) { await p.until(`document.querySelector('.main .file')`); last = (await p.state()).file; await p.key('v') }
await p.until(`document.querySelector('.main .file')`); await p.key('z'); await p.until(inC); await k.file(last); assert.match((await p.state()).left, /^1 /)
assert.deepEqual(p.errors, []); await p.stop()
