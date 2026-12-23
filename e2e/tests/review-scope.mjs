import { start } from '../rig.mjs'; import assert from 'node:assert/strict'
const p = await start({ name: 'e2e-review-scope' }); const total = await p.eval(`document.querySelectorAll('.file-row').length`)
const left = () => p.eval(`document.querySelectorAll('.file-row').length`); const box = (t) => p.eval(`(document.querySelector('.scope-panel input[aria-label="${t}"]').click(), 1)`)
await p.key('o'); await p.until(`document.querySelector('.scope-panel')`); assert.match(await p.eval(`document.querySelector('.scope-panel .ov-sub').innerText`), new RegExp(`${total} of ${total} files`))
// everything out, then one folder back in
await box('Every file'); await p.until(`/^0 of/.test(document.querySelector('.scope-panel .ov-sub').innerText)`); await p.until(`/Nothing in the review scope/.test(document.querySelector('.main').innerText)`)
await box('src/ui/components'); await p.until(`document.querySelectorAll('.file-row').length > 3`); assert.ok(await p.eval(`[...document.querySelectorAll('.file-row')].every((e) => e.title.startsWith('src/ui/components/'))`))
assert.equal(await p.eval(`document.querySelector('.scope-panel input[aria-label="src"]').indeterminate`), true, 'a folder partly in is neither on nor off')
// one file out, a folder folded away and back
const some = await left(); await box('src/ui/components/Help.tsx'); await p.until(`document.querySelectorAll('.file-row').length === ${some - 1}`)
await p.click('.scope-twisty'); await p.until(`document.querySelector('.scope-twisty').getAttribute('aria-expanded') === 'false'`); await p.click('.scope-twisty')
// patterns hide on top, and tests have a button of their own
await p.clickText('Review everything'); await p.until(`document.querySelectorAll('.file-row').length === ${total}`); await p.click('#scope-hide'); await p.type('*.tsx, docs/**'); await p.until(`![...document.querySelectorAll('.file-row')].some((e) => e.title.endsWith('.tsx'))`)
assert.ok(await p.eval(`!!document.querySelector('.scope-panel .hidden-by-pattern')`)); await p.clickText('Hide tests'); await p.until(`/Show tests/.test(document.querySelector('.scope-panel').innerText)`); await p.clickText('Show tests'); await p.until(`/Hide tests/.test(document.querySelector('.scope-panel').innerText)`)
await p.clickText('Done'); await p.until(`!document.querySelector('dialog[open]')`); const narrowed = await left(); assert.ok(narrowed < total)
await p.goto(); await p.until(`document.querySelectorAll('.file-row').length === ${narrowed}`)
assert.match(await p.eval(`document.querySelector('[aria-label^="Review scope"]').ariaLabel`), new RegExp(`${narrowed} of ${total}`), 'and it is remembered')
assert.deepEqual(p.errors, []); await p.stop()
