import { start } from '../rig.mjs'; import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'; import { join } from 'node:path'
const name = 'e2e-base-lost-on-restart'
let p = await start({ name, base: null }); await p.api('/api/base', 'PUT', { base: 'HEAD~4' }); await p.stop()
p = await start({ name, base: null, keep: true })
await p.until(`/Use HEAD~4 again/.test(document.querySelector('.empty')?.innerText)`); await p.shot('empty')
writeFileSync(join(p.cwd, 'loose.txt'), 'x\n'); await p.until(`/Last reviewed against HEAD~4/.test(document.querySelector('.sidebar').innerText)`); await p.shot('note')
await p.clickText('Use it again'); await p.until(`+document.querySelector('.side-progress strong').innerText > 10`, 2500)
assert.equal((await p.api('/api/meta')).base, 'HEAD~4'); assert.deepEqual(p.errors, []); await p.stop()
