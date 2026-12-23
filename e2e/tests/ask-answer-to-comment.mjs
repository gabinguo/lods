import assert from 'node:assert/strict'; import { start, open, boxes, boxOpen, inBox, leave, row, comments, done } from '../lib/writing-lib.mjs'
const p = await start({ name: 'e2e-ask-answer-to-comment' }); await open(p, 'src/ui/api.ts'); const top = `document.querySelector('.main .scroll').scrollTop`
await p.key('i'); await p.until(`document.activeElement.matches('.ask-box textarea')`); await p.type('Is this safe?'); await p.key('Enter'); await p.until(`document.querySelector('.ask-turn-foot')`, 20000); await p.shot('answer')
await p.clickText('Comment', '.ask-turn-foot button'); await boxOpen(p, 'lines 11–33'); assert.match((await boxes(p))[0][1], /^The riskiest part[\s\S]*const a = 1/); assert.deepEqual(await p.api('/api/comments'), [], 'nothing is posted')
// only the part selected, after what is there already
await p.eval(`const li = document.querySelector('.ask-answer li'); getSelection().selectAllChildren(li); return 1`); await p.clickText('Comment', '.ask-turn-foot button'); await p.until(`document.querySelector('.comment-box textarea').value.endsWith('\\n\\nfirst point')`); assert.equal((await boxes(p)).length, 1); await p.shot('box')
await done(p, assert)
