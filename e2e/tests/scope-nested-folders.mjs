import { start } from '../rig.mjs'; import { mkdirSync, writeFileSync } from 'node:fs'; import assert from 'node:assert/strict'
const p = await start({ name: 'e2e-scope-nested' }); mkdirSync(p.cwd + '/deep/er/still', { recursive: true }); writeFileSync(p.cwd + '/deep/er/still/a.txt', 'a\n'); await p.until(`document.querySelector('.file-row[title="deep/er/still/a.txt"]')`)
// folders that hold nothing but the next one are one row
await p.key('o'); await p.until(`document.querySelector('.scope-panel')`); await p.click('[aria-label="Collapse deep/er/still"]'); await p.until(`document.querySelector('[aria-label="Expand deep/er/still"]')`)
assert.deepEqual(p.errors, []); await p.stop()
