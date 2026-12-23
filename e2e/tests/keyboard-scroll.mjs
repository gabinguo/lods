import { start } from '../rig.mjs'; import assert from 'node:assert/strict'
const p = await start({ name: 'e2e-keyboard-scroll' }); await p.cdp('Page.bringToFront'); await p.cdp('Emulation.setFocusEmulationEnabled', { enabled: true })
const file = (n) => p.until(`document.querySelector('.main .file')?.id.endsWith('${n}')`)
const open = async (n) => { await p.key('P', { meta: true }); await p.until(`document.querySelector('dialog[open] input')`); await p.type(n); await p.until(`document.querySelector('dialog[open]').innerText.includes('${n}')`); await p.key('Enter'); await file(n); await p.until(`document.querySelector('.main diffs-container')?.offsetHeight > 100`) }
const top = `document.querySelector('.main .scroll').scrollTop`; const nav = async (key, vk) => { for (const type of ['rawKeyDown', 'keyUp']) await p.cdp('Input.dispatchKeyEvent', { type, key, code: key, windowsVirtualKeyCode: vk }) }
const git = (await p.eval(`[...document.querySelectorAll('.file-row')].map((e) => e.title)`)).indexOf('src/git.ts')
for (let i = 0; i < git; i++) await p.key('v')
await file('src/git.ts'); await p.until(`document.querySelector('.main diffs-container')?.offsetHeight > 2000`); await p.wait(400)
await nav('PageDown', 34); await p.until(`${top} > 300`); await nav('Home', 36); await p.until(`${top} === 0`)
// Chrome drops a scroll key that comes in the frame or two a smooth scroll takes to end
await p.wait(200); await p.key(' '); await p.until(`${top} > 300`)
// a side bar row keeps the focus when clicked: the page takes it
await p.clickText('README.md', '.file-row'); await file('README.md'); await p.until(`document.querySelector('.main diffs-container')?.offsetHeight > 900`); await p.wait(400); await nav('End', 35); await p.until(`${top} > 600`)
// a box that closed leaves it on the body
await p.key('n'); await p.key('c'); await p.until(`document.activeElement.tagName === 'TEXTAREA'`); await p.key('Escape'); await p.until(`!document.querySelector('.comment-box')`)
await nav('Home', 36); await p.until(`${top} === 0`)
// typing is never interrupted: the filter turns the page and keeps the focus
await p.key('/'); await p.type('icons.ts'); await file('icons.ts'); await p.wait(200); assert.equal((await p.state()).focus, 'file-filter')
await p.key('Escape')
// n reads a long change to its end before it leaves the file, and p goes back to its start
await open('icons.ts'); await p.key('n'); let s = await p.state(); assert.equal(s.file, 'src/ui/icons.ts'); assert.ok(s.scroll > 300, 'n goes further down the same change')
await p.key('c'); await p.until(`document.activeElement.tagName === 'TEXTAREA'`); await p.wait(200)
assert.ok(await p.eval(`const r = document.activeElement.getBoundingClientRect(); return r.top > 0 && r.bottom < innerHeight`), 'c comments on a line in view'); await p.key('Escape')
await p.key('p'); await p.until(`${top} < 5`)
for (let i = 0; i < 9 && (await p.state()).file === 'src/ui/icons.ts'; i++) { s = await p.state(); await p.key('n') }
assert.ok(s.scroll > 1200, 'the end was on screen before the page turned'); assert.notEqual((await p.state()).file, 'src/ui/icons.ts')
assert.deepEqual(p.errors, []); await p.stop()
