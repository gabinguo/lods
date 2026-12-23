import { start } from '../rig.mjs'; import assert from 'node:assert/strict'; import { execSync } from 'node:child_process'; import { writeFileSync } from 'node:fs'
// the page of a commit with no changes leaves the bar under it alone, so the button that passes the commit can be pressed
const p = await start({ name: 'e2e-empty-page-over-bar' }); const g = (c) => execSync('git -c user.name=a -c user.email=a@a ' + c, { cwd: p.cwd })
g('checkout -q HEAD~3 -b t'); g('commit -q --allow-empty -m "nothing here"'); writeFileSync(p.cwd + '/zz.txt', 'x\n'); g('add zz.txt'); g('commit -qm last')
await p.goto(); await p.until(`document.querySelector('.pick-branch').innerText === 't'`)
const fits = (s) => p.eval(`const e = document.querySelector('${s}'); return e.scrollWidth <= e.clientWidth`)
assert.ok(await fits('.pick-against'), 'a short branch leaves the base its room')
await p.clickText('All changes'); await p.until(`document.querySelector('.dropdown')`); await p.clickText('nothing here'); await p.until(`/Nothing to show/.test(document.querySelector('.empty')?.innerText) && document.querySelector('.ab-go')`)
await p.click('.ab-go'); await p.until(`document.querySelector('.main .file')?.id === 'file-zz.txt'`, 5000)
await p.stop(); assert.deepEqual(p.errors, [])
