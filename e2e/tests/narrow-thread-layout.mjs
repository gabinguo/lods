import { start } from '../rig.mjs'; import assert from 'node:assert/strict'
const p = await start({ name: 'e2e-narrow-thread', width: 800 })
for (const n of [5, 12]) await p.api('/api/comments', 'POST', { filePath: 'src/ui/useStored.ts', side: 'additions', lineNumber: n, body: 'c' + n, commit: 'all', status: 'open' })
await p.goto(); await p.until(`document.querySelector('li.file-row .count-pill')`); await p.key(']'); await p.until(`document.querySelector('.thread')?.getBoundingClientRect().height`)
assert.ok(await p.eval(`document.querySelector('.thread-head').offsetHeight`) <= 40, 'one line, no band under it'); await p.shot('threads')
await p.hover('.thread .msg'); await p.wait(200); await p.shot('hover')
await p.click('li.file-row[title="src/ui/useReview.ts"]'); await p.key('n'); await p.key('c'); await p.until(`document.querySelector('.comment-box-heading')`)
const [w, full] = await p.eval(`((h) => [h.clientWidth, h.scrollWidth])(document.querySelector('.comment-box-heading'))`); await p.shot('box'); assert.ok(w >= full, 'the target reads in full')
assert.deepEqual(p.errors, []); await p.stop()
