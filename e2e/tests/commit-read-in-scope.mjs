import { start } from '../rig.mjs'; import { kit } from '../lib/place-kit.mjs'; import assert from 'node:assert/strict'
const p = await start({ name: 'e2e-commit-scope' }); const k = kit(p); const [{ short }] = (await p.api('/api/meta')).commits; const scope = async (rules) => { await p.api('/api/scope', 'PUT', { rules, hide: [] }); await p.goto(); await k.settle() }
const read = async () => { await p.click('.pick-view'); await p.until(`document.querySelector('.menu-item')`); const n = await p.eval(`document.querySelectorAll('.menu-read').length`); await p.key('Escape'); return n }
await scope(['-', '+src/server.ts']); await k.view(short); assert.match((await p.state()).left, /^1 file/); await p.key('v')
await p.until(`!document.querySelector('.pick-view').innerText.includes('${short}')`); assert.equal(await read(), 1, 'done with in this scope, so the lead goes on past it')
await scope([]); assert.equal(await read(), 0, 'with files left in it, it is not read'); assert.deepEqual(p.errors, []); await p.stop()
