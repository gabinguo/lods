import { start, open, boxes, inBox, done } from '../lib/writing-lib.mjs'; import assert from 'node:assert/strict'
const p = await start({ name: 'e2e-typed-before-box' }); await open(p, 'src/ui/useStored.ts'); await p.key('n')
// all in one go, faster than the box can be drawn: none of it may run as a shortcut
const burst = (keys) => p.eval(`for (const key of ${JSON.stringify(keys)}) document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, composed: true })); return 1`)
await burst(['c', 'v', 'x', 'Backspace', 'Enter', 'Shift', 'j']); await p.until(inBox); assert.equal((await boxes(p))[0][1], 'v\nj'); assert.match((await p.state()).file, /useStored/)
await done(p, assert)
