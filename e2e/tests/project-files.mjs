import { start } from '../rig.mjs'; import { writeFileSync, mkdirSync } from 'node:fs'; import assert from 'node:assert/strict'
const p = await start({ name: 'e2e-project-files' }); mkdirSync(p.cwd + '/deep/only/here', { recursive: true }); writeFileSync(p.cwd + '/deep/only/here/note.txt', 'far down\n'); writeFileSync(p.cwd + '/logo.bin', Buffer.from([0, 1, 2, 0]))
await p.eval(`(document.querySelector('[aria-label="Browse every file of the project"]').click(), 1)`); await p.until(`document.querySelectorAll('.tree-row').length > 5`)
const rows = () => p.eval(`[...document.querySelectorAll('.tree-row')].map((e) => e.innerText.replace(/\\s+/g, ' ').trim())`); const row = (t) => p.click(`.tree-row[title="${t}"]`)
assert.ok((await rows()).some((r) => /deep\/only\/here/.test(r)), 'folders holding only a folder share one row')
await row('deep/only/here'); await p.until(`document.querySelector('.tree-row[title="deep/only/here/note.txt"]')`); await row('deep/only/here'); await p.until(`!document.querySelector('.tree-row[title="deep/only/here/note.txt"]')`)
// a file outside the review opens beside the diff, one inside it as its diff
await row('LICENSE'); await p.until(`/^LICENSE$/.test(document.querySelector('.ref-path')?.innerText)`); assert.equal(await p.eval(`document.querySelector('[aria-current="true"].tree-row')?.title`), 'LICENSE')
await p.click('.project-tree .tree-row[title^="README.md"]'); await p.until(`document.querySelector('.main .file').id === 'file-README.md'`)
// search: Enter opens the best match, nothing found says so, Esc clears
await p.click('[aria-label="Find a project file"]'); await p.type('note.txt'); await p.until(`document.querySelectorAll('.tree-row').length === 1`); await p.key('Enter'); await p.until(`/deep\\/only\\/here\\/note.txt/.test(document.querySelector('.ref-path')?.innerText)`)
await p.click('[aria-label="Find a project file"]'); await p.type('zzqqzz'); await p.until(`/No file matches/.test(document.querySelector('.project-tree').innerText)`); await p.key('Escape'); await p.until(`document.querySelectorAll('.tree-row').length > 5`)
await p.until(`document.querySelector('.tree-row[aria-expanded="true"]')`); await p.click('[aria-label="Collapse folders"]'); await p.until(`document.querySelector('.tree-row') && !document.querySelector('.tree-row[aria-expanded="true"]')`)
await row('logo.bin').catch(() => p.clickText('logo.bin', '.tree-row')); await p.until(`/binary|logo.bin/.test(document.querySelector('.ref-err')?.innerText ?? document.querySelector('.main .file').id)`)
// the panel is resized by its edge, and Esc closes it
await p.click('.tree-row[title="LICENSE"]'); await p.until(`document.querySelector('.ref-panel')`); const w = await p.eval(`document.querySelector('.ref-panel').offsetWidth`); const [x, y] = await p.at('.ref-grip'); await p.drag(x, y, x + 60, y); assert.ok(await p.eval(`document.querySelector('.ref-panel').offsetWidth`) < w, 'dragging its edge right narrows it')
await p.eval(`(document.activeElement.blur(), 1)`); await p.key('Escape'); await p.until(`!document.querySelector('.ref-panel')`); await p.clickText('Files', '.side-switch'); await p.until(`document.querySelector('.file-row')`)
assert.deepEqual(p.errors, []); await p.stop()
