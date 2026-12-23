import { start } from '../rig.mjs'; import assert from 'node:assert/strict'
const p = await start({ name: 'e2e-reply-does-not-reopen' })
const c = await p.api('/api/comments', 'POST', { filePath: 'src/types.ts', side: 'additions', lineNumber: 0, body: 'Fix this', commit: 'all', status: 'open' })
await p.api(`/api/comments/${c.id}/replies`, 'POST', { body: 'Done.', author: 'agent' }); await p.api(`/api/comments/${c.id}`, 'PATCH', { status: 'resolved' })
await p.goto(); await p.until(`document.querySelector('li.file-row .count-pill')`); await p.key(']'); await p.until(`document.getElementById('comment-${c.id}')?.getBoundingClientRect().height`); await p.until(`document.querySelector('[aria-label="Show every line of this file"]')`); await p.key('r'); await p.until(`document.querySelector('.thread .comment-box textarea')`)
await p.type('No, still wrong.'); await p.until(`/Reply and reopen/.test(document.querySelector('.comment-box .primary').innerText)`); await p.key('Enter', { shift: true })
await p.until(`document.querySelector('.notice')?.innerText.includes('Replied and reopened')`)
const [now] = await p.api('/api/comments'); assert.equal(now.status, 'open'); assert.equal(now.replies.length, 2); assert.equal(now.replies[1].author, 'you')
assert.ok(await p.eval(`!!document.querySelector('#comment-${c.id}.open')`)); assert.deepEqual(p.errors, []); await p.stop()
