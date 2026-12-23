import { start, open, inBox, done } from '../lib/writing-lib.mjs'; import assert from 'node:assert/strict'
const p = await start({ name: 'e2e-comment-box-grows' }); const tall = () => p.eval(`document.querySelector('.comment-box textarea').offsetHeight`)
// Firefox and older Safari cannot size a field to its text: the box does it for them
await p.cdp('Page.addScriptToEvaluateOnNewDocument', { source: `const real = CSS.supports; CSS.supports = (...a) => a[0] !== 'field-sizing' && real.apply(CSS, a); addEventListener('DOMContentLoaded', () => document.head.insertAdjacentHTML('beforeend', '<style>textarea { field-sizing: fixed !important }</style>'))` })
await p.goto(); await open(p, 'src/ui/useStored.ts'); await p.key('n'); await p.key('c'); await p.until(inBox); await p.type('one'); const one = await tall(); await p.type('\ntwo\nthree\nfour\nfive\nsix\nseven\neight'); const eight = await tall(); assert.ok(eight > one, `${one} then ${eight}`)
// a height dragged by hand is left alone
await p.eval(`(document.querySelector('.comment-box textarea').style.height = '90px', 1)`); await p.type('\nnine\nten'); assert.equal(await tall(), 90); await done(p, assert)
