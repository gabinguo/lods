import { start } from '../rig.mjs'; import { kit } from '../lib/place-kit.mjs'; import assert from 'node:assert/strict'
const p = await start({ name: 'e2e-arrow-paging' }); const k = kit(p)
for (const f of ['README.md', 'src/ui/App.tsx']) { await k.open(f); await k.settle(); await p.key('n'); await k.settle(); for (let i = 0; i < 3; i++) { await p.key(' '); await k.settle(); await p.key('ArrowDown'); await p.wait(100)
  const cut = await p.eval(`const r = document.querySelector('.main diffs-container').shadowRoot; const sel = r.querySelector('style[data-lods-cursor]').textContent.split(' { ')[0]; const v = document.querySelector('.main .scroll').getBoundingClientRect(); const b = [...r.querySelectorAll(sel)].map((e) => e.getBoundingClientRect()).find((b) => b.height); return b ? Math.min(b.top - v.top, v.bottom - b.bottom) : null`)
  assert.ok(cut !== null && cut >= -1.5, `${f}, page ${i}: the line is cut by ${cut}`) } }
assert.deepEqual(p.errors, []); await p.stop()
