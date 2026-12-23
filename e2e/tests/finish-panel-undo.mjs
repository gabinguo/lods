import { start } from '../rig.mjs'; import { kit } from '../lib/place-kit.mjs'; import assert from 'node:assert/strict'
const p = await start({ name: 'e2e-finish-undo' }); const k = kit(p); const says = `document.querySelector('.side-progress p').innerText`; const panel = `document.querySelector('.rb-finish-panel')`
await k.command('mark every'); await p.until(`/Done/.test(${says})`); await p.key('v'); await p.until(`/^1\\s/.test(${says})`); await p.until(`!document.querySelector('.notice')`)
// a last v by mistake: the panel that opens names the key that takes it back
await p.key('v'); await p.until(panel); await p.wait(300); assert.equal((await p.state()).toast, undefined, 'the side bar and the panel say it'); assert.match(await p.eval(`${panel}.innerText`), /Take back the last tick/); await p.shot('panel')
await p.key('z'); await p.until(`!${panel} && /^1\\s/.test(${says})`); assert.equal((await p.state()).toast, undefined)
await p.key('v'); await p.until(panel); await p.goto(); await p.until(`/Done/.test(${says})`); await p.wait(800); assert.equal((await p.state()).toast, undefined, 'nothing was just ticked'); await p.click('.rb-finish'); await p.until(panel); assert.doesNotMatch(await p.eval(`${panel}.innerText`), /Take back/)
// an unread file, and the key the panel shows goes there
await p.key('Escape'); const { file } = await p.state(); await p.key('v'); await p.until(`/^1\\s/.test(${says})`); await p.key('j'); await p.wait(200); assert.notEqual((await p.state()).file, file); await p.click('.rb-finish'); await p.until(panel); await p.key('u'); await p.until(`!${panel} && document.querySelector('.main .file').id === 'file-${file}'`)
assert.deepEqual(p.errors, []); await p.stop()
