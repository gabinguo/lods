import { start } from '../rig.mjs'; import assert from 'node:assert/strict'
const p = await start({ name: 'e2e-space-ticks-unread-files' }); await p.cdp('Page.bringToFront'); await p.cdp('Emulation.setFocusEmulationEnabled', { enabled: true })
await p.clickText('api.ts', '.file-row'); await p.until(`document.querySelector('.main .file').id.endsWith('api.ts')`); await p.click('.ab-go')
await p.until(`document.querySelector('.main .file').id.endsWith('App.tsx')`); await p.until(`document.querySelector('.main diffs-container')?.offsetHeight > 2000`); await p.wait(400)
const a = await p.state(); await p.key(' '); await p.until(`document.querySelector('.main .scroll').scrollTop > ${a.scroll + 200}`); await p.key(' '); const b = await p.state()
assert.equal(b.left, a.left, 'Space pages, it ticks nothing'); assert.equal(b.file, a.file)
assert.deepEqual(p.errors, []); await p.stop()
