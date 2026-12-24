import { start } from '../rig.mjs'; import assert from 'node:assert/strict'
import { rmSync, writeFileSync } from 'node:fs'; import { execSync } from 'node:child_process'; import { join } from 'node:path'
// a changed picture shows both versions, an added or deleted one the version there is
const dot = (hex) => Buffer.from(hex, 'base64')
const RED = dot('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==')
const GIF = dot('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7')
const p = await start({ name: 'e2e-picture', base: null })
const at = (f) => join(p.cwd, f)
writeFileSync(at('changed.png'), RED); writeFileSync(at('gone.gif'), GIF)
execSync('git add -A && git -c user.name=t -c user.email=t@x commit -qm pictures', { cwd: p.cwd })
writeFileSync(at('changed.png'), Buffer.concat([RED, Buffer.from([0])])); rmSync(at('gone.gif')); writeFileSync(at('added.gif'), GIF)
const drawn = `[...document.querySelectorAll('.main .file-pictures figure')].filter((f) => f.querySelector('img')?.naturalWidth === 1).map((f) => f.innerText.trim().split(' ')[0]).join()`
await p.until(`document.querySelectorAll('.side-files li.file-row').length === 3`)
for (const [file, says] of [['changed.png', 'Before,After'], ['gone.gif', 'Before'], ['added.gif', 'Added']]) {
  await p.click(`li.file-row[title="${file}"]`)
  await p.until(`document.querySelector('.main .file')?.id === 'file-${file}' && ${drawn} === '${says}'`)
}
await p.click('li.file-row[title="gone.gif"]'); await p.until(`document.querySelector('.main .picture-gone')?.innerText === 'Deleted'`)
const status = (q) => fetch(`${p.url}/api/image?${q}`).then((r) => r.status)
assert.equal(await status('path=changed.png&oid=1234567'), 404, 'an id outside the diff is refused')
assert.equal(await status('path=../x.png&oid=1234567'), 400); assert.equal(await status('path=package.json&oid=1234567'), 400)
assert.deepEqual(p.errors, []); await p.stop()
