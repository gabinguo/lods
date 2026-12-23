import { start } from '../rig.mjs'; import assert from 'node:assert/strict'
const p = await start({ name: 'e2e-empty-review', base: null })
await p.until(`/No uncommitted changes/.test(document.querySelector('.empty')?.innerText)`)
assert.equal(await p.eval(`!!document.querySelector('.ab-go') || !!document.querySelector('.ab-hunk')`), false)
await p.key('i'); await p.until(`document.querySelector('.ask-empty')`); assert.equal(await p.eval(`!!document.querySelector('.ask-starter')`), false); await p.shot('ask')
await p.clickText('Choose what to compare against'); await p.until(`document.querySelector('.rb-menu [role^=menuitem]')`); await p.shot('menu')
assert.equal(await p.eval(`document.activeElement.getAttribute('role')`), 'menuitemradio'); assert.deepEqual(p.errors, []); await p.stop()
