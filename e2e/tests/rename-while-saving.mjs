import { start } from '../rig.mjs'; import { kit } from '../lib/place-kit.mjs'; import assert from 'node:assert/strict'
import { renameSync, writeFileSync } from 'node:fs'
await Promise.all([true, false].map(async (fails) => {
  const p = await start({ name: 'e2e-rename-saving-' + fails }); const k = kit(p); const box = `document.querySelector('.main .comment-box textarea')?.value`
  writeFileSync(p.cwd + '/aaa.txt', Array.from({ length: 12 }, (_, i) => 'line ' + i + '\n').join('')); await p.until(`document.querySelector('.file-row[title="aaa.txt"]')`); await k.open('aaa.txt'); await k.settle(); await p.key('c'); await p.until(`document.activeElement.tagName === 'TEXTAREA'`); await p.type('some words')
  await p.eval(`const f = window.fetch; window.fetch = async (u, o) => { if (o?.method === 'POST' && String(u).endsWith('/api/comments')) { await new Promise((r) => (window.go = r)); if (${fails}) throw new Error('down') } return f(u, o) }; return 1`)
  await p.key('Enter', { shift: true }); await p.until('window.go'); renameSync(p.cwd + '/aaa.txt', p.cwd + '/bbb.txt'); await k.file('bbb.txt'); await k.settle(); assert.ok(!(await p.eval(box))); await p.eval('(window.go(), 1)')
  if (fails) await p.until(`${box} === 'some words'`)
  else { await p.until(`!Object.keys(sessionStorage).some((k) => /draft.*(aaa|bbb)/.test(k))`); await p.wait(300); assert.ok(!(await p.eval(box))); assert.equal(await p.eval(`document.querySelectorAll('.row-unsent').length`), 0) }
  assert.deepEqual(p.errors, []); await p.stop()
}))
