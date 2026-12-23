import { start } from '../rig.mjs'; import assert from 'node:assert/strict'
const p = await start({ name: 'e2e-sidebar-head-truncated' })
const cut = () => p.eval(`return ['.pick-repo','.pick-branch','.pick-against'].filter(s=>{const e=document.querySelector(s); return e.scrollWidth>e.clientWidth})`)
assert.deepEqual(await cut(), [])
assert.ok(await p.eval(`return (()=>{const b=document.querySelector('.pick-base').getBoundingClientRect(), s=document.querySelector('.side-top').getBoundingClientRect(); return b.right<=s.right&&b.top>=s.top&&b.bottom<=s.bottom})()`))
assert.deepEqual(p.errors, []); await p.stop()
