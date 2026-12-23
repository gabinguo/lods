import { start } from '../rig.mjs'; import { kit } from '../lib/place-kit.mjs'; import assert from 'node:assert/strict'
const p = await start({ name: 'e2e-layout-shifts' }); const k = kit(p)
await k.open('src/git.ts'); await k.settle(); await p.until(`document.querySelector('[aria-label^="Show every line"]')`)
await p.wheel(700, 400, 3000); await k.settle()
// the line at the top of the view stays there through every change of layout
const keeps = async (what, act) => {
  const was = await k.lines(); const [line, top] = Object.entries(was).sort((a, b) => a[1] - b[1])[0]
  await act(); await p.wait(300); await k.settle(); await p.wait(200); const now = (await k.lines())[line]
  assert.ok(now !== undefined && Math.abs(now - top) <= 60, `${what}: line ${line} was at ${top}, now ${now}`)
}
await keeps('one column', () => p.key('s')); await keeps('two columns', () => p.key('s'))
await keeps('wrap', () => p.key('w')); await keeps('no wrap', () => p.key('w'))
await keeps('every line', () => p.click('[aria-label^="Show every line"]')); await keeps('only the changes', () => p.click('[aria-label^="Show only"]'))
// following a symbol: the line pressed is on screen beside the panel, and after it
const spot = await p.eval(`const s=document.querySelector('.main .scroll').getBoundingClientRect(); for(const r of document.querySelector('.main diffs-container').shadowRoot.querySelectorAll('[data-additions] [data-line]')){const q=r.getBoundingClientRect(); if(q.top<s.top+400||q.bottom>s.bottom-20) continue; const t=[...r.querySelectorAll('span')].find(e=>/^[a-zA-Z]{4,}$/.test(e.innerText.trim())&&!/^(const|return|await|function|export|async|import|string|number)$/.test(e.innerText.trim())); if(t){const b=t.getBoundingClientRect(); return [b.left+b.width/2,b.top+b.height/2,r.dataset.line]}}`)
await p.click(spot[0], spot[1], { alt: true }); await p.until(`document.querySelector('.ref-panel')`, 20000); await p.wait(300); await k.settle()
assert.ok((await k.lines())[spot[2]] !== undefined, 'the line pressed is on screen beside the panel'); await p.shot('ref')
await p.key('Escape'); await p.until(`!document.querySelector('.ref-panel')`); await p.wait(300); await k.settle(); assert.ok((await k.lines())[spot[2]] !== undefined, 'and after it is closed')
assert.deepEqual(p.errors, []); await p.stop()
