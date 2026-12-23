import { start, open, on } from '../lib/side-lib.mjs'; import { readFileSync } from 'node:fs'; import assert from 'node:assert/strict'
// a page left open over an update talks to a server that lacks what it asks for
const p = await start({ name: 'e2e-older-server' }); const F = 'src/ui/useStored.ts'; const line = readFileSync(p.cwd + '/' + F, 'utf8').split('\n').findIndex((l) => l.includes('.catch(saveFailed(')) + 1
await p.cdp('Page.addScriptToEvaluateOnNewDocument', { source: `const real = window.fetch; window.asked = []
window.fetch = async (url, o) => {
  const u = String(url); window.asked.push(u)
  if (u.startsWith('/api/versions') || /\\/api\\/lang\\/(definition|references)/.test(u) || u === '/api/ask') return u.includes('lang') ? new Response('{"error":"no such lookup"}', { status: 422 }) : new Response('<h1>Not Found</h1>', { status: 404 })
  const r = await real(url, o); const headers = new Headers(r.headers); headers.delete('etag'); return r.status === 304 ? r : new Response(r.body, { status: r.status, headers })
}` })
await p.goto(); await open(p, F)
// F12 on a name, and the same through its menu: refused in words
await on(p, '.main', line, 'saveFailed', 'additions', { meta: true }); await p.until(`/^no such lookup/.test(document.querySelector('.notice')?.innerText)`); await p.until(`!document.querySelector('.notice')`)
await on(p, '.main', line, 'saveFailed', 'additions', { button: 'right' }); await p.until(`document.querySelector('.symbol-menu')`); await p.clickText('Find references', '.symbol-menu button'); await p.until(`/^no such lookup/.test(document.querySelector('.notice')?.innerText)`)
await p.key('i'); await p.until(`document.activeElement?.closest('.ask-panel')`); await p.type('Why?'); await p.key('Enter'); await p.until(`/the server answered 404/.test(document.querySelector('.ask-error')?.innerText)`)
assert.deepEqual(p.errors, []); await p.stop()
