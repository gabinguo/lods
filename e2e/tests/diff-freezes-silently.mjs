import { start } from '../rig.mjs'; import assert from 'node:assert/strict'
import { execSync } from 'node:child_process'
const p = await start({ name: 'e2e-diff-freezes', base: null }); const git = (c) => execSync('git ' + c, { cwd: p.cwd, stdio: 'pipe' })
git('branch bb HEAD~4'); await p.api('/api/base', 'PUT', { base: 'bb' })
await p.until(`document.querySelector('.main .file')`)
await p.api('/api/patchsets', 'POST', {}); git('branch -D bb')
await p.until(`/This diff stopped updating/.test(document.querySelector('.ab-alert')?.innerText)`); await p.shot('stopped')
await p.api('/api/base', 'PUT', { base: 'HEAD~4' }); await p.until(`!document.querySelector('.ab-alert')`)
// a round of the branch that was left has nothing to show on another
await p.until(`(await fetch('/api/meta').then((r) => r.json())).patchsets.length`)
await p.click('.pick-view'); await p.clickText('Since round 1', '[role^=menuitem]'); await p.until(`/Since round 1/.test(document.querySelector('.pick-view').innerText)`)
git('checkout -q -b other'); await p.until(`/All changes/.test(document.querySelector('.pick-view').innerText)`)
await p.until(`document.querySelector('.main .file')`); assert.deepEqual(p.errors, []); await p.stop()
