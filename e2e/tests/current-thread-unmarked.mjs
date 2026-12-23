import { start } from '../rig.mjs'; import assert from 'node:assert/strict'
const p = await start({ name: 'e2e-current-thread' })
const ids = []; for (const n of [0, 5, 12]) ids.push((await p.api('/api/comments', 'POST', { filePath: 'src/ui/useStored.ts', side: 'additions', lineNumber: n, body: 'c' + n, commit: 'all', status: 'open' })).id)
await p.goto(); await p.until(`document.querySelector('li.file-row .count-pill')`); await p.key(']'); await p.until(`document.querySelector('#comment-${ids[0]}.is-current')`)
await p.key(']'); await p.key(']'); await p.until(`document.querySelector('#comment-${ids[2]}.is-current')`)
assert.equal(await p.eval(`document.querySelectorAll('.thread.is-current').length`), 1)
assert.ok(await p.eval(`[...document.querySelectorAll('.thread')].filter((t) => t.getAnimations().length).length`) <= 1, 'one ring at a time')
await p.wait(1000); await p.shot('marked'); await p.key('R', { shift: true }); await p.until(`document.querySelector('#comment-${ids[2]}.is-current.collapsed')`)
assert.equal((await p.api('/api/comments')).find((c) => c.id === ids[2]).status, 'resolved'); assert.deepEqual(p.errors, []); await p.stop()
