import { start } from '../rig.mjs'; import assert from 'node:assert/strict'
import { rmSync, symlinkSync, writeFileSync } from 'node:fs'; import { join } from 'node:path'
const p = await start({ name: 'e2e-symlink-swap', base: null })
rmSync(join(p.cwd, 'README.md')); symlinkSync('LICENSE', join(p.cwd, 'README.md')); writeFileSync(join(p.cwd, 'z.txt'), 'z\n')
const rows = `[...document.querySelectorAll('.side-files li.file-row')]`
await p.until(`${rows}.length === 2`); await p.click('li.file-row[title="README.md"]')
await p.until(`document.querySelector('.main diffs-container')?.shadowRoot?.textContent.includes('LICENSE')`); await p.shot('swap')
await p.key('v'); await p.until(`${rows}.filter((r) => r.classList.contains('is-viewed')).length === 1`); assert.equal(await p.eval(`${rows}.length`), 2)
assert.deepEqual(p.errors, []); await p.stop()
