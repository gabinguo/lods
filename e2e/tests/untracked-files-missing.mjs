import { start } from '../rig.mjs'; import assert from 'node:assert/strict'
import { mkdirSync, symlinkSync, writeFileSync } from 'node:fs'; import { join } from 'node:path'
const p = await start({ name: 'e2e-untracked-files', base: null })
mkdirSync(join(p.cwd, 'folder')); symlinkSync('nowhere', join(p.cwd, 'dangling')); symlinkSync('folder', join(p.cwd, 'dirlink')); writeFileSync(join(p.cwd, 'quo"te.txt'), 'hi\n')
await p.until(`document.querySelectorAll('.side-files li.file-row').length === 3`)
assert.deepEqual(await p.eval(`[...document.querySelectorAll('.side-files li.file-row')].map((r) => r.title).sort()`), ['dangling', 'dirlink', 'quo"te.txt'])
await p.key('v'); await p.key('v'); await p.shot('list'); assert.deepEqual(p.errors, []); await p.stop()
