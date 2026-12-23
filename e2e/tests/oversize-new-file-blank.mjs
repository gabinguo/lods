import { start } from '../rig.mjs'; import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'; import { join } from 'node:path'
const p = await start({ name: 'e2e-oversize-new-file-blank', base: null })
writeFileSync(join(p.cwd, 'src/big.ts'), Array.from({ length: 20000 }, (_, i) => `export const value${i} = 'some text that makes the line longer ${i}'`).join('\n'))
await p.until(`/Too large to show as a diff/.test(document.querySelector('.main .file-held')?.innerText)`)
assert.match(await p.eval(`document.querySelector('.main .file-held').innerText`), /1\.\d MB/)
assert.match(await p.eval(`document.querySelector('.side-files li.file-row').innerText`), /1\.\d MB/)
await p.shot('large'); await p.clickText('Open the file')
await p.until(`document.querySelector('.ref-panel, .refpanel, [aria-label*="eference"]')`)
await p.until(`[...document.querySelectorAll('*')].some((e) => e.shadowRoot?.textContent.includes('value3'))`)
await p.shot('open'); assert.deepEqual(p.errors, []); await p.stop()
