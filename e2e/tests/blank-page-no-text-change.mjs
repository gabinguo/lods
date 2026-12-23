import { start } from '../rig.mjs'; import assert from 'node:assert/strict'
import { chmodSync, writeFileSync } from 'node:fs'; import { execSync } from 'node:child_process'; import { join } from 'node:path'
const p = await start({ name: 'e2e-blank-page', base: null })
writeFileSync(join(p.cwd, 'logo.png'), Buffer.from([137, 80, 78, 71, 0, 0, 1])); writeFileSync(join(p.cwd, 'empty.txt'), '')
execSync('git mv src/ui/scope.ts src/ui/moved.ts', { cwd: p.cwd }); chmodSync(join(p.cwd, 'tsconfig.json'), 0o755)
const rows = `[...document.querySelectorAll('.side-files li.file-row')]`
await p.until(`${rows}.length === 4`)
assert.equal(await p.eval(`document.querySelector('.side-files').innerText.includes('+0')`), false)
for (const [file, says] of [['logo.png', 'Binary file'], ['empty.txt', 'New empty file'], ['src/ui/moved.ts', 'It was src/ui/scope.ts'], ['tsconfig.json', 'From 100644 to 100755']]) {
  await p.click(`li.file-row[title="${file}"]`)
  await p.until(`document.querySelector('.main .file')?.id === 'file-${file}' && document.querySelector('.main .file-held')?.innerText.includes(${JSON.stringify(says)})`)
  assert.equal(await p.eval(`document.querySelector('.ab-hunk').innerText`), 'No text changes')
}
await p.shot('mode'); assert.deepEqual(p.errors, []); await p.stop()
