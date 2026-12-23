import { start } from '../rig.mjs'; import { kit } from '../lib/place-kit.mjs'; import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
const p = await start({ name: 'e2e-disk-edit' }); const k = kit(p); const f = p.cwd + '/README.md'
await k.open('README.md'); await k.settle(); for (let i = 0; i < 4; i++) await p.key('n'); await p.wheel(700, 400, 300); await k.settle()
// a line in the middle of the view, found again by its text
const at = await k.lines(); const text = readFileSync(f, 'utf8').split('\n'); const line = Object.keys(at).map(Number).find((n) => at[n] > 200 && text[n - 1].length > 30); const top = at[line]
const edited = async (body, by, what) => {
  await k.edit(() => writeFileSync(f, body)); await p.until(`document.querySelector('.main diffs-container')?.offsetHeight > 900`); await k.settle(); await p.wait(700)
  const now = (await k.lines())[line + by]; assert.ok(Math.abs(now - top) <= 2, `${what}: line ${line} was at ${top}, now ${now}`)
}
await edited([...text, 'one more', ''].join('\n'), 0, 'a line at the end')
await edited(['# new', 'x', 'y', 'z', 'q', '', ...text].join('\n'), 6, 'six lines before it')
// the cursor goes with its line
await p.key('n'); await k.settle(); const c = Number(await k.cursor()); assert.ok(c); const body = readFileSync(f, 'utf8');
await k.edit(() => writeFileSync(f, 'again\n' + body)); await p.until(`document.querySelector('.main diffs-container')?.shadowRoot.querySelector('style[data-lods-cursor]')?.textContent.includes('number="${c + 1}"')`)
assert.ok((await k.lines())[c + 1] !== undefined, 'the cursor is still in view')
// every line shown stays that way, on the same line
await p.until(`document.querySelector('[aria-label^="Show every line"]')`); await p.click('[aria-label^="Show every line"]'); await p.until(`document.querySelector('.main .file').hasAttribute('data-whole')`); await k.settle(); await p.wheel(700, 400, -260); await k.settle(); const whole = Object.entries(await k.lines()).find((e) => e[1] > 100)
await k.edit(() => writeFileSync(f, 'and again\n' + readFileSync(f, 'utf8'))); await p.until(`document.querySelector('.main .file').hasAttribute('data-whole') && document.querySelector('[aria-label^="Show only"]')`); await k.settle(); await p.wait(500)
const n = (await k.lines())[Number(whole[0]) + 1]; assert.ok(Math.abs(n - whole[1]) <= 2, `every line: ${whole}, now ${n}`)
assert.deepEqual(p.errors, []); await p.stop()
