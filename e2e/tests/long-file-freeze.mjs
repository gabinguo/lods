import { start } from '../rig.mjs'; import assert from 'node:assert/strict'
import { writeFileSync as w, mkdirSync } from 'node:fs'; import { execSync } from 'node:child_process'
// a small change in a long file opens at once, and its colours arriving later leave everything in place
const p = await start({ name: 'e2e-long-file-freeze', base: null }); const git = (c) => execSync('git -c user.name=a -c user.email=a@a ' + c, { cwd: p.cwd })
const lines = (n) => Array.from({ length: n }, (_, i) => `export const make${i} = (alpha: number, opts?: { beta: string }) => ({ ...opts, sum: alpha + ${i}, text: \`n \${alpha}\` }) // note`)
const files = { a: [40, 20], b: [5000, 500], c: [8000, 30], d: [5000, 500] }; mkdirSync(p.cwd + '/src/s')
for (const [n, [len]] of Object.entries(files)) w(`${p.cwd}/src/s/${n}.ts`, lines(len).join('\n') + '\n'); git('add -A'); git('commit -qm base')
for (const [n, [len, every]] of Object.entries(files)) w(`${p.cwd}/src/s/${n}.ts`, lines(len).map((x, i) => (i % every === 7 ? x + ' edited' : x)).join('\n') + '\n')
// colours are held back until __go(), to look at the page while they are on their way
await p.cdp('Page.addScriptToEvaluateOnNewDocument', { source: `
  window.__long = []; window.__painted = []; new PerformanceObserver((l) => l.getEntries().forEach((e) => __long.push(Math.round(e.duration)))).observe({ type: 'longtask', buffered: true })
  const held = []; let open = false; window.__go = () => { open = true; held.splice(0).forEach((f) => f()) }
  const Real = Worker; window.Worker = class extends Real { addEventListener(t, fn) { super.addEventListener(t, t !== 'message' ? fn : (e) => (e.data.requestType === 'diff' && __painted.push(1), open || e.data.requestType !== 'diff' ? fn(e) : held.push(() => fn(e)))) } }` })
// a freeze is seconds long; a shared CI machine is slow enough to need more room than a desk
const LIMIT = process.env.CI ? 2000 : 700
try {
  await p.goto(); await p.eval(`window.S = () => document.querySelector('.main diffs-container')?.shadowRoot; window.coloured = () => new Set([...S().querySelectorAll('[data-line] span[data-char]')].map((e) => e.getAttribute('style'))).size > 3
    window.chosen = () => { const [r] = getSelection().getComposedRanges({ shadowRoots: [S()] }), g = document.createRange(); g.setStart(r.startContainer, r.startOffset); g.setEnd(r.endContainer, r.endOffset); return g.toString() }; return 0`)
  await p.until(`S()?.querySelector('[data-line]')`); await p.wait(500)
  const on = (f) => p.until(`document.querySelector('.main .file')?.id === 'file-src/s/${f}.ts' && S()?.querySelector('[data-line]')`)
  const quick = async (f, k) => { const n = await p.eval('__long.length'); await p.key(k); await on(f); await p.wait(300); const worst = Math.max(0, ...await p.eval(`__long.slice(${n})`)); assert.ok(worst < LIMIT, `${f} held the page for ${worst} ms`) }
  await quick('b', 'j'); assert.equal(await p.eval('coloured()'), false, 'rows are drawn before their colours')
  // find, a selection and a half-written comment, all made on plain rows
  await p.key('n'); await p.key('c'); await p.until(`document.querySelector('.comment-box textarea')`); await p.type('half written')
  await p.key('f', { meta: true }); await p.until(`document.querySelector('.find input')`); await p.type('edited'); await p.until(`CSS.highlights.get('lods-find')?.size > 0`)
  // find slides the code sideways to its match: wait for it to come to rest
  await p.until(`S().querySelector('[data-additions]').scrollLeft > 0 && window.__x === (window.__x = S().querySelector('[data-additions]').scrollLeft)`)
  const at = await p.eval(`const r = [...S().querySelectorAll('[data-additions] [data-line]')].find((e) => /make9 /.test(e.textContent)); const t = r.querySelector('span[data-char]').firstChild; const i = t.data.indexOf('alpha + 9'); const g = document.createRange(); g.setStart(t, i); g.setEnd(t, i + 9); const b = g.getBoundingClientRect(); return [b.left, b.right, b.top + b.height / 2]`)
  await p.drag(at[0] + 1, at[2], at[1] - 1, at[2])
  assert.equal(await p.eval('chosen()'), 'alpha + 9'); const scroll = (await p.state()).scroll
  await p.eval('__go()'); await p.until('coloured()')
  await p.until(`chosen() === 'alpha + 9'`, 3000); assert.equal((await p.state()).scroll, scroll, 'the page did not move')
  await p.until(`[...CSS.highlights.get('lods-find')].length > 0 && [...CSS.highlights.get('lods-find')].every((r) => r.startContainer.isConnected && r.toString() === 'edited')`, 3000)
  assert.equal(await p.eval(`document.querySelector('.comment-box textarea').value`), 'half written', 'the comment being written is untouched')
  // coming back finds the colours there already; a new theme colours it again
  await p.click('.find [aria-label^="Close find"]'); await p.eval(`document.activeElement.blur(), getSelection().empty()`); await quick('a', 'k'); await p.until('coloured()'); await p.wait(500); const painted = await p.eval('__painted.length'); assert.ok(painted > 0); await quick('b', 'j'); await p.until('coloured()'); assert.equal(await p.eval('__painted.length'), painted, 'nothing is coloured twice')
  const look = `S().querySelector('[data-additions] [data-line] span[style]').getAttribute('style')`; const was = await p.eval(look)
  // the comment box is open again and has the keys
  await p.eval('document.activeElement.blur()'); await p.key(','); await p.until(`document.querySelector('[aria-label="Syntax theme for light mode"]')`)
  await p.eval(`const s = document.querySelector('[aria-label="Syntax theme for light mode"]'); s.value = 'one-light'; s.dispatchEvent(new Event('change', { bubbles: true })); return 0`)
  await p.key('Escape'); await p.until(`coloured() && ${look} !== ${JSON.stringify(was)}`)
  // a large change, opened on request
  await p.key('j'); await p.until(`document.querySelector('.main .is-collapsed')`); await quick('c', 'x'); await quick('d', 'j')
  assert.deepEqual(p.errors, [])
} catch (e) { console.log(await p.shot('fail'), p.errors); throw e } finally { await p.stop() }
