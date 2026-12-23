import { start } from '../rig.mjs'; import { rmSync, writeFileSync } from 'node:fs'; import assert from 'node:assert/strict'
const p = await start({ name: 'e2e-ask-place-gone' }); const F = p.cwd + '/aaa.txt'; writeFileSync(F, 'one\ntwo\n'); await p.until(`document.querySelector('.file-row[title="aaa.txt"]')`); await p.click('.file-row[title="aaa.txt"]'); await p.until(`document.querySelector('.main .file')?.id === 'file-aaa.txt'`)
await p.key('i'); await p.until(`document.activeElement?.closest('.ask-panel')`); await p.type('What is this?'); await p.key('Enter'); await p.until(`document.querySelector('.ask-turn-foot')`, 20000); await p.until(`document.querySelector('.ask-turn button.ask-place')`)
// the file leaves the change: what the question was about is still said, but leads nowhere
rmSync(F); await p.until(`document.querySelector('.ask-turn span.ask-place') && !document.querySelector('.ask-turn button.ask-place')`); assert.match(await p.eval(`document.querySelector('.ask-turn .ask-place').innerText`), /aaa\.txt/)
assert.deepEqual(p.errors, []); await p.stop()
