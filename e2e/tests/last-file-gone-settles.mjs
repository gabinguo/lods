import { start } from '../rig.mjs'; import { kit } from '../lib/place-kit.mjs'; import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'; import { unlinkSync, writeFileSync } from 'node:fs'
const p = await start({ name: 'e2e-last-gone', base: null }); const w = (f, t) => writeFileSync(p.cwd + '/' + f, t); const git = (...a) => execFileSync('git', a, { cwd: p.cwd, stdio: 'ignore' })
git('stash', '-u'); await p.goto(); await p.until(`document.querySelector('.empty')`); w('m.txt', 'one\n'); await p.until(`document.querySelector('.main .file')`); await p.wait(200); unlinkSync(p.cwd + '/m.txt'); await p.until(`!document.querySelector('.main .file')`)
w('z.txt', 'zed\nline\n'); await p.until(`document.getElementById('file-z.txt')`); w('a.txt', 'a\n'); await p.until(`document.querySelectorAll('.file-row').length === 2`); await p.wait(400); assert.equal((await p.state()).file, 'z.txt', 'the file being read stays on the page')
assert.deepEqual(p.errors, []); await p.stop()
