import { start } from '../rig.mjs'; import assert from 'node:assert/strict'; import { execFileSync } from 'node:child_process'; import { readFileSync } from 'node:fs'
const p = await start({ name: 'e2e-renamed-file' }); const text = readFileSync(p.cwd + '/test.ts', 'utf8').split('\n')[63]
const c = await p.api('/api/comments', 'POST', { filePath: 'test.ts', side: 'additions', lineNumber: 64, lineContent: text, body: 'on the old name', commit: 'all', status: 'open' })
await p.goto(); execFileSync('git', ['mv', 'test.ts', 'check.ts'], { cwd: p.cwd })
await p.until(`document.querySelector('li.file-row[title="check.ts"] .count-pill')`); await p.key(']')
await p.until(`document.getElementById('comment-${c.id}')?.getBoundingClientRect().height && document.querySelector('.main .file').id === 'file-check.ts'`); await p.shot('renamed')
assert.equal(await p.eval(`!!document.querySelector('dialog.orphan[open]')`), false); await p.click('.side-switch')
await p.until(`document.querySelector('.comment-file')?.title === 'check.ts'`); assert.equal((await p.api('/api/comments'))[0].filePath, 'test.ts'); assert.deepEqual(p.errors, []); await p.stop()
