import { start } from '../rig.mjs'; import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
const p = await start({ name: 'e2e-n-skips-held-files' })
const file = (n) => p.until(`document.querySelector('.main .file')?.id.endsWith('${n}')`)
writeFileSync(p.cwd + '/src/aaa_big.ts', Array.from({ length: 900 }, (_, i) => `export const a${i} = ${i}`).join('\n') + '\n')
await p.until(`document.querySelector('.file-row[title="src/aaa_big.ts"]')`, 20000)
for (let i = 0; i < 60 && !(await p.state()).file.endsWith('aaa_big.ts'); i++) await p.key('n')
assert.equal((await p.state()).file, 'src/aaa_big.ts', 'n stops at a file held back'); assert.equal(await p.eval(`document.querySelector('.ab-hunk').innerText`), '')
await p.key('c'); await p.until(`document.querySelector('.notice')?.innerText.includes('press x')`)
await p.key('x'); await p.until(`document.querySelector('.ab-hunk').innerText === 'Hunk 1 of 1'`); await p.key('x'); await p.until(`document.querySelector('.file-held')`)
await p.key('n'); await file('src/git.ts'); await p.wait(200); await p.key('p'); await file('src/aaa_big.ts')
assert.deepEqual(p.errors, []); await p.stop()
