import { start } from '../rig.mjs'; import { kit } from '../lib/place-kit.mjs'; import assert from 'node:assert/strict'
const p = await start({ name: 'e2e-commit-untick' }); const k = kit(p); const [{ short }] = (await p.api('/api/meta')).commits; const F = 'src/git.ts'; const all = async () => (await p.api('/api/viewed'))['master@HEAD~4/all']?.filter((e) => e.startsWith(F + ':'))
const press = async () => { const { left } = await p.state(); await p.click(`.file-row[title="${F}"]`); await k.file(F); await p.key('v'); await p.until(`document.querySelector('.side-progress p').innerText.replace(/\\s+/g, ' ') !== '${left}'`); await p.wait(300) }
await press(); const was = await all(); assert.equal(was.length, 1); await k.view(short); await press(); await press(); assert.deepEqual(await all(), was, 'a tick made on the whole change is not the commit’s to take')
assert.deepEqual(p.errors, []); await p.stop()
