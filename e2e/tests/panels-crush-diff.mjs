import { start } from '../rig.mjs'; import assert from 'node:assert/strict'
const p = await start({ name: 'e2e-panels-crush-diff' })
const w = () => p.eval(`const o={}; for (const [k,s] of Object.entries({side:'.sidebar',ref:'.ref-panel',ask:'.ask-panel',page:'.stage'})) o[k]=Math.round(document.querySelector(s)?.getBoundingClientRect().width??0); o.over=document.documentElement.scrollWidth-innerWidth; o.go=Math.round(document.querySelector('.ab-go').getBoundingClientRect().right-document.querySelector('.stage').getBoundingClientRect().right); return o`)
const good = (x, l) => { assert.ok(x.page >= 480, `${l}: page ${x.page}`); assert.ok(x.over <= 0 && x.go <= 0, `${l}: fits ${JSON.stringify(x)}`) }
await p.key('i'); await p.until(`document.activeElement.matches('.ask-box textarea')`); await p.type('q'); await p.key('Enter'); await p.until(`document.querySelector('.ask-answer')&&!document.querySelector('.ask-status')`, 20000)
await p.type('kept words')
// a file outside the review opens in Reference
await p.key('P', { meta: true }); await p.until(`document.querySelector('.pal-input input')`)
const outside = await p.eval(`const all=(await (await fetch('/api/files')).json()); return (all.files??all).find(f=>/tsconfig|LICENSE/.test(f))`)
await p.type(outside); await p.until(`document.querySelector('.pal-row')`); await p.key('Enter'); await p.until(`document.querySelector('.ref-panel')`)
let x = await w(); good(x, '1440 all'); assert.ok(x.side && x.ref && x.ask, '1440 shows all ' + JSON.stringify(x))
// the Reference grip follows the pointer, though Ask is on its right
const grab = () => p.eval(`const b=document.querySelector('.ref-grip').getBoundingClientRect(); return [b.left+b.width/2, 500]`)
await p.size(1728, 900); let g = await grab(); await p.drag(g[0], g[1], g[0] + 40, g[1]); let h = await grab(); assert.ok(Math.abs(h[0] - g[0] - 40) < 3, `grip moved ${h[0] - g[0]}`)
await p.drag(h[0], h[1], 100, h[1]); good(await w(), 'dragged wide')
await p.size(1280, 800); await p.until(`innerWidth===1280`); x = await w(); good(x, '1280'); assert.ok(x.side && x.ref && !x.ask, 'Ask waits ' + JSON.stringify(x))
await p.eval(`document.activeElement.blur()`); await p.key('i'); x = await w(); good(x, '1280 ask'); assert.ok(x.ask && !x.ref, 'i brings Ask back')
assert.equal(await p.eval(`document.querySelector('.ask-box textarea').value`), 'kept words'); assert.ok(await p.eval(`!!document.querySelector('.ask-answer')`))
await p.size(900, 700); x = await w(); good(x, '900'); assert.ok(x.ask && !x.side && !x.ref, JSON.stringify(x))
await p.key('b', { meta: true }); x = await w(); good(x, '900 side'); assert.ok(x.side && !x.ask, 'cmd+B brings the side bar')
await p.key('b', { meta: true }); x = await w(); assert.ok(x.ask && !x.side, 'and gives the room back')
await p.key('i'); await p.key('Escape'); x = await w(); good(x, '900 closed ask'); assert.ok(x.ref, 'closing Ask shows Reference'); await p.eval(`document.activeElement.blur()`); await p.key('Escape'); x = await w(); assert.ok(!x.ref, 'Esc closes it')
await p.key('i'); await p.size(720, 450); x = await w(); assert.ok(x.page >= 400 && x.over <= 0 && x.go <= 0, JSON.stringify(x))
assert.deepEqual(p.errors, []); await p.stop()
