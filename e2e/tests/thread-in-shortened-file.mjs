import assert from 'node:assert/strict'; import { start, open, boxes, boxOpen, inBox, leave, row, comments, done } from '../lib/writing-lib.mjs'
import { unlinkSync, writeFileSync } from 'node:fs'
const p = await start({ name: 'e2e-thread-shortened' }); const F = 'src/ui/useStored.ts'; const seen = `(document.querySelector('.main .thread')?.offsetHeight ?? 0) > 50 && document.querySelector('.main .chip-outdated')`
await open(p, F); await p.key('n'); await p.key('c'); await p.until(inBox); await p.type('please simplify'); await p.key('Enter', { shift: true }); const [c] = await comments(p, 1); assert.ok(c.side === 'additions' && c.lineNumber > 7, 'below where the file will end')
const lands = async () => { await p.key(']'); await p.wait(2200); assert.equal(await p.eval(`!!document.querySelector('dialog[open]')`), false); await p.until(`document.querySelector('.thread.is-current')?.offsetHeight`) }
// an agent writes it much shorter, then takes it away: the thread is still there to read
writeFileSync(p.cwd + '/' + F, "import { api } from './api'\n\n// moved\nexport * from './prefs'\nexport const a = 1\n"); await p.until(seen); await lands(); await p.shot('short')
unlinkSync(p.cwd + '/' + F); await p.until(`document.querySelector('.file-notes .thread') && ${seen}`); await lands(); await p.shot('deleted'); await done(p, assert)
