import { start } from '../rig.mjs'; import { kit } from '../lib/place-kit.mjs'; import assert from 'node:assert/strict'
const p = await start({ name: 'e2e-bulk-unview' }); const k = kit(p)
await k.open('README.md'); await k.settle(); const { left } = await p.state()
const ask = async () => { await k.command('unview every'); await p.until(`/^Unview \\d+ files?\\?/.test(document.querySelector('dialog.confirm[open]')?.innerText)`) }
const confirm = () => p.click('dialog.confirm[open] .primary')
// nothing viewed yet: the command says so
await k.command('unview every'); await k.toast('/no file shown is viewed/')
await k.command('mark every'); await k.toast('/files marked viewed/'); const done = (await p.state()).left; assert.notEqual(done, left)
// it asks first: Enter lands on Cancel, Escape closes, and neither takes a tick away
for (const no of ['Enter', 'Escape']) { await p.key('Escape'); await ask(); await p.shot('confirm'); await p.key(no); await p.until(`!document.querySelector('dialog[open]')`); assert.equal((await p.state()).left, done) }
// only the files the filter shows lose their tick
await p.key('Escape'); await p.key('/'); await p.type('src/ui/components'); await p.wait(200); await p.key('Enter')
await ask(); await confirm(); await k.toast('/\\d+ files? no longer viewed: press z to undo/'); await p.shot('toast')
const some = (await p.state()).left; assert.notEqual(some, done); assert.notEqual(some, left)
await p.key('z'); await p.wait(200); assert.equal((await p.state()).left, done)
// with no filter, all of them do, and their hunks with them
await p.key('/'); await p.key('a', { meta: true }); await p.key('Backspace'); await p.wait(200); await p.key('Escape')
await ask(); await confirm(); await k.toast('/no longer viewed/'); await p.wait(200); assert.equal((await p.state()).left, left)
await k.open('README.md'); await k.settle(); assert.ok(!(await p.eval(`/[1-9]\\d* of/.test(document.querySelector('.hunk-progress')?.innerText ?? '')`)), 'no hunk is left ticked')
assert.deepEqual(p.errors, []); await p.stop()
