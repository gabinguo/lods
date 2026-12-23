import { start, open, boxes, boxOpen } from '../lib/writing-lib.mjs'; import assert from 'node:assert/strict'
const p = await start({ name: 'e2e-gutter-range' }); await open(p, 'src/ui/useStored.ts'); const num = (n) => p.eval(`const e = [...document.querySelector('.main diffs-container').shadowRoot.querySelectorAll('[data-additions] [data-column-number="${n}"]')].find((e) => e.getBoundingClientRect().height); const b = e.getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]`)
// dragging down the numbers opens a box for all of them
let a = await num(6); let b = await num(9); await p.drag(...a, ...b); await boxOpen(p, '6–9'); await p.key('Escape'); await p.until(`!document.querySelector('.comment-box')`)
// Esc in the middle of a drag calls it off
a = await num(6); b = await num(9); const ev = (type, [x, y], more = {}) => p.cdp('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: 1, clickCount: 1, ...more }); await ev('mousePressed', a); for (let i = 1; i < 5; i++) await ev('mouseMoved', [a[0], a[1] + ((b[1] - a[1]) * i) / 4]); await p.key('Escape'); await ev('mouseReleased', b, { buttons: 0 }); await p.wait(300); assert.equal((await boxes(p)).length, 0)
// the overview strip goes to the place it is pressed at
const top = () => p.eval(`document.querySelector('.main .scroll').scrollTop`); const r = await p.eval(`const b = document.querySelector('.ruler').getBoundingClientRect(); return [b.left + 6, b.top, b.height]`); await p.drag(r[0], r[1] + r[2] * 0.5, r[0], r[1] + r[2] * 0.97); await p.until(`document.querySelector('.main .scroll').scrollTop > 0`); const low = await top(); await p.click(r[0], r[1] + 2); await p.until(`document.querySelector('.main .scroll').scrollTop < ${low}`)
// the path is copied from the bar over the page
await p.hover('.file-path'); await p.click('.file-copy'); await p.until(`document.querySelector('.file-copy').ariaLabel === 'Copied'`); assert.equal(await p.eval(`navigator.clipboard.readText()`), 'src/ui/useStored.ts'); await p.until(`document.querySelector('.file-copy').ariaLabel === 'Copy path'`)
assert.deepEqual(p.errors, []); await p.stop()
