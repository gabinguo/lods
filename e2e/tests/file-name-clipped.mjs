import { start } from '../rig.mjs'; import assert from 'node:assert/strict'
const p = await start({ name: 'e2e-file-name-clipped', width: 800 })
const file = 'src/ui/useViewedProgress.ts'
const has = await p.eval(`[...document.querySelectorAll('.sidebar .file-row')].map(e=>e.innerText.split('\\n')[0])`)
for (const n of [3, 5]) await p.api('/api/comments', 'POST', { filePath: file, side: 'additions', lineNumber: n, lineContent: 'x', body: 'c', commit: 'all' })
await p.goto(); await p.key('/'); await p.type('useViewedProgress'); await p.until(`document.querySelector('.main .file')?.id==='file-${file}'`)
const look = () => p.eval(`const b=document.querySelector('.file-base'), d=document.querySelector('.file-dir'), q=document.querySelector('.file-path').getBoundingClientRect(), r=b.getBoundingClientRect(); return {cut:b.scrollWidth>b.clientWidth||r.right>q.right+.5, dots:getComputedStyle(b).textOverflow, dir:d.getBoundingClientRect().width, over:document.querySelector('.file-head').scrollWidth-document.querySelector('.stage-file').clientWidth}`)
let x = await look(); assert.ok(!x.cut, '800: whole ' + JSON.stringify(x) + has); assert.ok(x.over <= 0)
await p.size(640, 700); await p.until(`innerWidth===640`); x = await look(); assert.equal(x.dots, 'ellipsis'); if (x.cut) assert.equal(Math.round(x.dir), 0, 'the folder goes first')
// at any width the name is cut only once the folder is gone
for (const w of [700, 900, 1000, 1100, 1440]) { await p.size(w, 700); x = await look(); assert.ok(!x.cut || x.dir < 1, w + JSON.stringify(x)) }
assert.deepEqual(p.errors, []); await p.stop()
