import { start } from '../rig.mjs'; import assert from 'node:assert/strict'
const p = await start({ name: 'e2e-raw-json-toasts', base: null })
await p.eval(`window.seen = []; new MutationObserver(() => document.querySelectorAll('.notice').forEach((n) => window.seen.push(n.className + ' ' + n.innerText))).observe(document.body, { childList: true, subtree: true, characterData: true }); return 1`)
// a branch the picker still lists and git no longer has
const { execSync } = await import('node:child_process'); execSync('git branch gone', { cwd: p.cwd })
await p.until(`(await fetch('/api/meta').then((r) => r.json())).refs.includes('gone')`)
await p.click('.pick-base'); await p.until(`/gone/.test(document.querySelector('.rb-menu')?.innerText)`)
execSync('git branch -D gone', { cwd: p.cwd }); await p.clickText('gone', '[role^=menuitem]')
await p.until(`window.seen.length`); const said = await p.eval(`window.seen.join('|')`)
assert.match(said, /is-error/); assert.match(said, /Could not change the base/); assert.doesNotMatch(said, /[{}]|fatal/)
await p.shot('toast'); await p.stop()
