import { start } from '../rig.mjs'; import assert from 'node:assert/strict'
import { appendFileSync, writeFileSync } from 'node:fs'; import { join } from 'node:path'
const p = await start({ name: 'e2e-viewed-not-carried' })
const left = `+document.querySelector('.side-progress strong').innerText`; const view = (t) => p.click('.pick-view').then(() => p.clickText(t, '[role^=menuitem]'))
const file = (await p.state()).file; const total = await p.eval(left)
await p.key('v'); await p.until(`${left} === ${total - 1}`)
await p.key('m'); await p.key('m'); let rounds = []; for (let i = 0; i < 100 && !rounds.length; i++) { await p.wait(30); rounds = await p.api('/api/patchsets') }
appendFileSync(join(p.cwd, file), '\n// edited since\n'); writeFileSync(join(p.cwd, 'born.ts'), 'export const born = 1\n')
await p.until(`${left} === ${total + 1}`)
await view('Since round 1'); await p.until(`document.querySelector('.pick-view').innerText.includes('Since round') && ${left} === 2 && document.querySelector('.ab-go') && document.querySelector('.main diffs-container')?.shadowRoot.querySelector('[data-line]')`)
await p.key('v'); await p.until(`${left} === 1`); await p.key('v'); await p.until(`document.querySelector('.side-progress strong').innerText === 'Done'`)
await p.key('Escape'); await view('All changes')
await p.until(`document.querySelector('.pick-view').innerText.includes('All changes') && ${left} === ${total - 1}`)
assert.equal(await p.eval(`!!document.querySelector('.changed-note')`), false)
assert.deepEqual(p.errors, []); await p.stop()
