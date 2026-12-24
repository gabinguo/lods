import { start } from '../rig.mjs'; import assert from 'node:assert/strict'
const p = await start({ name: 'e2e-files-as-tree' }); const files = () => p.eval(`[...document.querySelectorAll('.file-row')].map((e) => e.title)`); const stops = () => p.eval(`document.querySelectorAll('.side-body [tabindex="0"]').length`)
const flat = await files(); await p.click('[aria-label="View as tree"]'); await p.until(`document.querySelector('.dir-row')`)
assert.deepEqual((await files()).sort(), [...flat].sort(), 'the tree holds the same files'); assert.equal(await p.eval(`document.querySelector('.file-row[title="src/git.ts"] .dir').innerText`), '')
// a folder folds, says how many files it holds, and the list keeps one tab stop
const src = flat.filter((f) => f.startsWith('src/')).length; assert.equal(await p.eval(`+document.querySelector('.dir-row[title="src"] .dir-count').innerText`), src)
await p.clickText('git.ts', '.file-row'); await p.until(`document.querySelector('.main .file').id === 'file-src/git.ts'`); assert.equal(await stops(), 1)
await p.click('.dir-row[title="src"]'); await p.until(`!document.querySelector('.file-row[title^="src/"]')`); assert.equal(await stops(), 1)
// the keyboard does the same
await p.eval(`(document.querySelector('.dir-row[title="src"]').focus(), 1)`); await p.key('ArrowRight'); await p.until(`document.querySelector('.file-row[title="src/git.ts"]')`); await p.key('ArrowLeft'); await p.until(`!document.querySelector('.file-row[title^="src/"]')`); await p.key('Enter'); await p.until(`document.querySelector('.file-row[title="src/git.ts"]')`); await p.key(' '); await p.until(`!document.querySelector('.file-row[title^="src/"]')`)
// a filter looks inside folded folders, and moving on to a file opens its folder
await p.eval(`(document.activeElement.blur(), 1)`); await p.key('/'); await p.type('git.ts'); await p.until(`document.querySelector('.file-row[title="src/git.ts"]')`); await p.key('Escape'); await p.until(`!document.querySelector('.file-row[title^="src/"]')`)
await p.key('j'); await p.until(`document.querySelector('.file-row[aria-current="true"][title^="src/"]')`)
// one button folds every folder, the inner ones too
await p.click('[aria-label="Collapse folders"]'); await p.until(`document.querySelector('.dir-row') && !document.querySelector('.dir-row[aria-expanded="true"]') && !document.querySelector('.file-row[title^="src/"]')`)
await p.click('.dir-row[title="src"]'); await p.until(`document.querySelector('.file-row[title="src/git.ts"]')`); assert.equal(await p.eval(`document.querySelectorAll('.dir-row[aria-expanded="true"]').length`), 1)
await p.key('j'); await p.until(`document.querySelector('.file-row[aria-current="true"]')`)
// a viewed file goes to the tree of viewed ones
const now = await p.eval(`document.querySelector('.file-row[aria-current="true"]').title`); await p.key('v'); await p.until(`document.querySelector('[aria-label="Viewed files"] .dir-row') && document.querySelector('[aria-label="Viewed files"] .file-row')?.title === ${JSON.stringify(now)}`)
await p.shot('tree')
// the choice outlives a reload
await p.wait(300); await p.goto(); await p.until(`document.querySelector('.dir-row')`); await p.click('[aria-label="View as list"]'); await p.until(`!document.querySelector('.dir-row')`)
assert.deepEqual(p.errors, []); await p.stop()
