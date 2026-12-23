import { start } from '../rig.mjs'; import assert from 'node:assert/strict'
const p = await start({ name: 'e2e-summary-only' }); await p.click('.rb-finish'); const panel = `document.querySelector('.rb-finish-panel').innerText`; assert.match(await p.eval(panel), /No unresolved comments to hand over/)
await p.click('.fp-summary textarea'); await p.type('All good, ship it'); await p.until(`/Copy the summary for an agent/.test(${panel})`); await p.clickText('Copy the summary'); await p.until(`!document.querySelector('.rb-finish-panel')`); assert.match(await p.eval(`navigator.clipboard.readText()`), /All good, ship it/)
assert.deepEqual(p.errors, []); await p.stop()
