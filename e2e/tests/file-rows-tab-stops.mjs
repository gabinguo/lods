import { start } from '../rig.mjs'; import assert from 'node:assert/strict'
const p = await start({ name: 'e2e-file-rows-tab-stops' }); const stops = `[...document.querySelectorAll('.file-row')].filter((e) => e.tabIndex === 0).map((e) => e.title)`
await p.clickText('git.ts', '.file-row'); await p.until(`document.querySelector('.main .file').id.endsWith('git.ts')`); assert.deepEqual(await p.eval(stops), ['src/git.ts'])
await p.eval(`document.querySelector('.file-row[tabindex="0"]').focus(), 0`); const f = () => p.eval('document.activeElement.title')
await p.key('ArrowDown'); assert.equal(await f(), 'src/langWorker.ts'); await p.key('ArrowUp'); await p.key('ArrowUp'); assert.notEqual(await f(), 'src/git.ts'); await p.key('Home'); assert.equal(await f(), 'package.json')
await p.key('Enter'); await p.until(`document.querySelector('.main .file').id === 'file-package.json' && document.activeElement.className === 'scroll'`)
// the file on the page folded away: the list still has a stop
await p.key('v'); await p.wait(200); await p.clickText('package.json', '.file-row'); await p.click('.side-fold'); assert.equal((await p.eval(stops)).length, 1)
assert.deepEqual(p.errors, []); await p.stop()
