import { start } from '../rig.mjs'; import assert from 'node:assert/strict'
const p = await start({ name: 'e2e-bad-base', base: 'origin/nope' })
await p.until(`/Cannot find origin\\/nope/.test(document.querySelector('.empty')?.innerText)`)
await p.shot('bad'); assert.equal(await p.eval(`!!document.querySelector('.ab-go')`), false)
await p.key('b', { meta: true }); await p.until(`!document.querySelector('.sidebar')`)
await p.clickText('Choose what to compare against'); await p.until(`document.querySelector('.rb-menu [role^=menuitem]')`)
await p.shot('menu'); await p.clickText('Working tree only', '[role^=menuitem]')
await p.until(`/No uncommitted changes/.test(document.querySelector('.empty')?.innerText)`)
assert.deepEqual(p.errors, []); await p.stop()
