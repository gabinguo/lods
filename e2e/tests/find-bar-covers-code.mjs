import { start } from '../rig.mjs'; import assert from 'node:assert/strict'
const p = await start({ name: 'e2e-find-bar-covers-code', width: 1440 })
const row = (n) => `[...document.querySelector('.main diffs-container').shadowRoot.querySelectorAll('[data-line="${n}"]')].at(-1)?.getBoundingClientRect()`
await p.key('P', { meta: true }); await p.until(`document.querySelector('.pal-input input')`); await p.type('useViewedProgress.ts'); await p.until(`document.querySelector('.pal-row')`); await p.key('Enter'); await p.until(`document.querySelector('.main .file')?.id==='file-src/ui/useViewedProgress.ts'`)
await p.until(row(1)); await p.eval(`document.querySelector('.main .scroll').scrollTop=0`)
await p.key('f', { meta: true }); await p.type('import'); await p.until(`${row(1)}.top >= document.querySelector('.find').getBoundingClientRect().bottom`, 3000)
await p.key('Escape'); await p.until(`!document.querySelector('.find') && document.querySelector('.main .scroll').scrollTop===0`)
// away from the top, opening and closing it moves nothing
await p.eval(`document.querySelector('.main .scroll').scrollTop=300`); await p.wait(400)
const at = () => p.eval(`return (()=>{const sc=document.querySelector('.main .scroll').getBoundingClientRect(); const e=[...document.querySelector('.main diffs-container').shadowRoot.querySelectorAll('[data-line]')].find(e=>e.getBoundingClientRect().top>sc.top+200); return [e.dataset.line, Math.round(e.getBoundingClientRect().top)]})()`)
const a = await at(); await p.key('f', { meta: true }); await p.wait(400); assert.deepEqual(await at(), a, 'open'); await p.key('Escape'); await p.wait(400); assert.deepEqual(await at(), a, 'close')
await p.size(800, 700); await p.key('f', { meta: true })
const o = await p.eval(`return (()=>{const f=document.querySelector('.find').getBoundingClientRect(), m=document.querySelector('.main').getBoundingClientRect(); return [f.left-m.left, m.right-f.right, document.querySelector('.find').scrollWidth-document.querySelector('.find').clientWidth]})()`)
assert.ok(o[0] >= 0 && o[1] >= 0 && o[2] <= 0, 'inside the page: ' + o)
assert.deepEqual(p.errors, []); await p.stop()
