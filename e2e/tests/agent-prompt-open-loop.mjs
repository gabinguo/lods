import { start } from '../rig.mjs'; import assert from 'node:assert/strict'; import { execSync } from 'node:child_process'
const p = await start({ name: 'e2e-agent-prompt' }); const sha = (await p.api('/api/meta')).commits[0].sha
const c = await p.api('/api/comments', 'POST', { filePath: 'src/git.ts', side: 'additions', lineNumber: 6, lineContent: 'x', body: 'fix it', status: 'open', commit: sha })
await p.until(`/1 comment/.test(document.querySelector('.side-switch').innerText)`)
await p.click('.rb-finish'); await p.clickText('Copy 1 unres'); await p.until(`/copied/.test(document.querySelector('.notice')?.innerText)`)
const text = await p.eval(`navigator.clipboard.readText()`)
assert.ok(text.includes(`src/git.ts:6 on commit ${sha.slice(0, 7)} (comment ${c.id})`), text)
// do what it says, word for word: the thread is answered and closed
for (const line of text.split('\n').filter((l) => l.startsWith('curl'))) execSync(line.replace('<id>', c.id))
const [now] = await p.api('/api/comments'); assert.equal(now.status, 'resolved'); assert.equal(now.replies[0].author, 'agent')
assert.deepEqual(p.errors, []); await p.stop()
