import { start } from '../rig.mjs'; import assert from 'node:assert/strict'
const p = await start({ name: 'e2e-large-file-count' })
const file = (n) => p.until(`document.querySelector('.main .file')?.id.endsWith('${n}')`)
await p.clickText('server.ts', '.file-row'); await file('server.ts'); await p.until(`document.querySelector('.main diffs-container')`)
await p.clickText('Sidebar.tsx', '.file-row'); await file('Sidebar.tsx')
const [held, add, del] = await p.eval(`[document.querySelector('.file-held').innerText, ...document.querySelector('.file-head').innerText.match(/[+](\\d+)\\s*[^\\d](\\d+)/).slice(1).map(Number)]`)
assert.ok(held.includes(`${add + del} changed lines`), `${held} says what the header says: +${add} -${del}`)
assert.deepEqual(p.errors, []); await p.stop()
