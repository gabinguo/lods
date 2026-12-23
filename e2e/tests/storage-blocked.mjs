import { start, open, boxes, boxOpen, inBox, comments, done } from '../lib/writing-lib.mjs'; import assert from 'node:assert/strict'
const p = await start({ name: 'e2e-storage-blocked' }); const F = 'src/ui/useStored.ts'
// a browser told to block site data throws on every touch of it: the review still works, it only stops outliving a reload
await p.cdp('Page.addScriptToEvaluateOnNewDocument', { source: `for (const k of ['localStorage', 'sessionStorage']) Object.defineProperty(window, k, { get() { throw new DOMException('denied', 'SecurityError') } })` })
await p.goto(); assert.equal(await p.eval(`try { return !localStorage } catch { return 'blocked' }`), 'blocked'); await open(p, F); await p.key('n'); await p.key('c'); await p.until(inBox); await p.type('written without storage'); await p.key('Enter', { shift: true }); assert.equal((await comments(p, 1))[0].body, 'written without storage')
await p.click('.rb-finish'); await p.click('.fp-summary textarea'); await p.type('Mind the API'); await p.key('Enter', { meta: true }); await p.until(`/copied 1 comment/.test(document.querySelector('.notice')?.innerText)`); assert.match(await p.eval(`navigator.clipboard.readText()`), /Mind the API[\s\S]*written without storage/)
await done(p, assert)
// and what another version of the page left there in a form nobody can read is passed over
const q = await start({ name: 'e2e-storage-garbled' }); await q.cdp('Page.addScriptToEvaluateOnNewDocument', { source: `sessionStorage.setItem('lods:page', '{half'); for (const k of Object.keys(sessionStorage)) if (k.startsWith('lods:open:')) sessionStorage.setItem(k, '{half')` })
await open(q, F); await q.key('n'); await q.key('c'); await q.until(inBox); await q.goto(); await open(q, F); assert.deepEqual(await boxes(q), []); await done(q, assert)
