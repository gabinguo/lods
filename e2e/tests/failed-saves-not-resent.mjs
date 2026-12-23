import { start } from '../rig.mjs'; import assert from 'node:assert/strict'
const p = await start({ name: 'e2e-failed-saves-not-resent' })
const offline = (offline) => p.cdp('Network.emulateNetworkConditions', { offline, latency: 0, downloadThroughput: -1, uploadThroughput: -1 })
await p.cdp('Network.enable'); await offline(true)
await p.key('v'); await p.key('v')
await p.until(`/2 changes not saved/.test(document.querySelector('.ab-alert')?.innerText)`)
await p.shot('waiting')
await offline(false)
await p.until(`!document.querySelector('.ab-alert')`)
const files = Object.values(await p.api('/api/viewed'))[0]; const hunks = Object.values(await p.api('/api/viewed-hunks'))[0]
assert.equal(files.length, 2, 'both ticks reached the server'); assert.equal(Object.keys(hunks).length, 2, 'and their hunks')
await p.stop()
