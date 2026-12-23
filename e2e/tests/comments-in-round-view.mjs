import { start } from '../rig.mjs'; import assert from 'node:assert/strict'; import { readFileSync, writeFileSync } from 'node:fs'
const p = await start({ name: 'e2e-comments-in-round-view' })
const f = p.cwd + '/src/ui/api.ts', lines = readFileSync(f, 'utf8').split('\n')
const post = (n) => p.api('/api/comments', 'POST', { filePath: 'src/ui/api.ts', side: 'additions', lineNumber: n, lineContent: lines[n - 1], body: 'on line ' + n, commit: 'all', status: 'open' })
const near = await post(33), far = await post(5); await p.api('/api/patchsets', 'POST', {})
writeFileSync(f, lines.with(33, lines[33] + ' // fixed').join('\n'))
await p.goto(); await p.clickText('All changes'); await p.clickText('ince round 1', '.menu-item')
await p.until(`document.querySelectorAll('li.file-row').length === 1 && document.getElementById('comment-${near.id}')`)
assert.equal(await p.eval(`document.querySelector('li.file-row .count-pill').innerText.trim()`), '2')
// the one no hunk of the round holds is said out loud, and opens on its own line
assert.match(await p.eval(`document.querySelector('.file-unshown').innerText`), /1 comment sits on lines not shown here/); await p.shot('round')
await p.click('.file-unshown'); await p.until(`((r) => r?.height > 0 && r.top > 0 && r.bottom < innerHeight)(document.getElementById('comment-${far.id}')?.getBoundingClientRect())`)
assert.equal(await p.eval(`!!document.querySelector('.file-unshown, dialog.orphan[open]')`), false); await p.shot('whole')
await p.key(']'); await p.until(`document.querySelector('#comment-${near.id}.is-current')`)
// the panel stays in the round too
await p.clickText('2 comments'); await p.clickText('on line 5', '.comment-list li'); await p.until(`document.querySelector('#comment-${far.id}.is-current')`)
await p.clickText('Files'); assert.equal(await p.eval(`document.querySelectorAll('li.file-row').length`), 1); assert.deepEqual(p.errors, []); await p.stop()
