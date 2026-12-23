import { start } from '../rig.mjs'; import assert from 'node:assert/strict'; import { readFileSync, writeFileSync } from 'node:fs'
const p = await start({ name: 'e2e-reanchor-comments' })
const f = p.cwd + '/src/types.ts', text = readFileSync(f, 'utf8'), lines = text.split('\n')
const post = (n, body) => p.api('/api/comments', 'POST', { filePath: 'src/types.ts', side: 'additions', lineNumber: n, lineContent: lines[n - 1], body, commit: 'all', status: 'open' })
const c = await post(23, 'follow me')
await p.goto(); await p.click('li.file-row[title="src/types.ts"]')
const slot = (id) => `document.getElementById('comment-${id}')?.closest('[slot]')?.slot`
await p.until(`${slot(c.id)} === 'annotation-additions-23'`)
// three lines above: the thread goes down with its code
writeFileSync(f, '// 1\n// 2\n// 3\n' + text)
await p.until(`${slot(c.id)} === 'annotation-additions-26'`)
assert.equal((await p.api('/api/comments'))[0].lineNumber, 23, 'the stored place is not rewritten')
// twelve, and ] goes to the thread rather than to a dialog
writeFileSync(f, '// x\n'.repeat(12) + text); await p.until(`${slot(c.id)} === 'annotation-additions-35'`)
await p.key(']'); await p.until(`((r) => r?.height > 0 && r.top > 0 && r.bottom < innerHeight)(document.getElementById('comment-${c.id}')?.getBoundingClientRect())`)
assert.equal(await p.eval(`!!document.querySelector('dialog.orphan[open]')`), false); await p.shot('moved')
// the code itself rewritten: the thread stays, and says so with the code it was about
writeFileSync(f, text.replace(lines[22], '// something else entirely')); await p.until(`document.querySelector('#comment-${c.id} .chip-outdated')`)
assert.ok((await p.eval(`document.querySelector('#comment-${c.id} .thread-code').innerText`)).includes(lines[22].trim())); await p.shot('outdated')
// a comment written in the page keeps the lines around it, so a common line is told from its copies
writeFileSync(f, text); await p.until(`!document.querySelector('#comment-${c.id} .chip-outdated')`)
await p.key('n'); await p.key('c'); await p.until(`document.querySelector('.comment-box textarea')`); await p.type('mine'); await p.key('Enter', { shift: true })
let all; for (let i = 0; i < 100 && all?.length !== 2; i++) { all = await p.api('/api/comments'); await p.wait(30) }
assert.ok(all[1].context.after.length, 'context is stored'); assert.deepEqual(p.errors, []); await p.stop()
