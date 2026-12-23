import { start } from '../rig.mjs'; import assert from 'node:assert/strict'
const p = await start({ name: 'e2e-finish-clipped', width: 720, height: 450 })
await p.api('/api/comments', 'POST', { filePath: 'vite.config.ts', side: 'additions', lineNumber: 6, lineContent: '', body: 'fix it', status: 'open' })
await p.until(`/1 comment/.test(document.querySelector('.side-switch').innerText)`)
await p.click('.rb-finish'); await p.shot('top'); await p.wheel(560, 200, 600)
await p.until(`((b) => b.bottom <= innerHeight && document.elementFromPoint(b.left + 40, b.top + b.height / 2)?.closest('.fp-action'))([...document.querySelectorAll('.fp-action')].pop().getBoundingClientRect())`, 3000)
await p.shot('scrolled'); assert.deepEqual(p.errors, []); await p.stop()
