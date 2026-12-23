import assert from 'node:assert/strict'; import { start, open, boxes, boxOpen, inBox, leave, row, comments, done } from '../lib/writing-lib.mjs'
import { execFileSync } from 'node:child_process'; import { unlinkSync, writeFileSync } from 'node:fs'
const F = 'src/ui/useStored.ts'
const ways = { gone: (at) => unlinkSync(at), short: (at) => writeFileSync(at, "export const x = 1\n"), moved: (_, cwd) => execFileSync('git', ['mv', F, 'src/ui/stored.ts'], { cwd }) }
await Promise.all(Object.entries(ways).map(async ([how, change]) => {
  const p = await start({ name: 'e2e-typing-' + how }); 
  await open(p, F); await p.key('n'); await p.key('c'); await p.until(inBox); const was = await p.eval(`document.querySelector('.file-head').innerText`)
  // prose holds v, u and j: outside the box they turn pages and tick files
  let typed = '', after = 0; change(p.cwd + '/' + F, p.cwd); for (const t = Date.now(); Date.now() - t < 20000 && after < 40; ) { const c = 'very vague jump '[typed.length % 16]; await p.key(c); typed += c; if (after || (await p.eval(`document.querySelector('.file-head')?.innerText`)) !== was) after++ }
  assert.equal(after, 40, how); await p.until(`${inBox} && document.activeElement.offsetHeight > 40`); assert.equal((await boxes(p))[0]?.[1], typed, how); assert.deepEqual(await p.api('/api/viewed'), {}, how); await p.shot('box')
  await p.key('Enter', { shift: true }); const [c] = await comments(p, 1); assert.ok(c.lineNumber && c.lineContent, 'posted with the code it was about'); await p.until(`document.querySelector('.main .thread')?.offsetHeight`); await done(p, assert)
}))
