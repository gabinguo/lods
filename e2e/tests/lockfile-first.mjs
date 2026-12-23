import { start } from '../rig.mjs'; import assert from 'node:assert/strict'
const p = await start({ name: 'e2e-lockfile-first' }); const rows = await p.eval(`[...document.querySelectorAll('.file-row')].map((e) => e.title)`)
assert.equal((await p.state()).file, 'package.json'); assert.equal(rows.at(-1), 'package-lock.json', 'the lockfile closes the queue')
await p.clickText('package-lock.json', '.file-row'); await p.until(`document.querySelector('.file-held')`); assert.equal((await p.state()).hunk, '', 'no hunks to count on a page that shows none')
assert.deepEqual(p.errors, []); await p.stop()
