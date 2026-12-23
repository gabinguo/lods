export { start } from '../rig.mjs'
/** open a file from the side bar and wait for its whole version, which replaces the first one */
export const open = async (p, name) => {
  await p.until(`[...document.querySelectorAll('.file-row')].some((e) => e.title === '${name}')`)
  await p.eval(`[...document.querySelectorAll('.file-row')].find((e) => e.title === '${name}').click()`)
  await p.until(`document.querySelector('.main .file')?.id === 'file-${name}' && document.querySelector('.main diffs-container')?.shadowRoot.querySelector('[data-line]')`)
  await p.until(`document.querySelector('[aria-label^="Show every line"]')`, 5000).catch(() => {})
  await p.wait(400)
}
export const boxes = (p) => p.eval(`[...document.querySelectorAll('.comment-box')].map((e) => [e.querySelector('.comment-box-heading')?.innerText.replace(/\\s+/g, ' ').replace('Comment on ', ''), e.querySelector('textarea').value])`)
export const boxOpen = (p, where) => p.until(`document.activeElement?.closest('.comment-box')?.querySelector('.comment-box-heading')?.innerText.includes(${JSON.stringify(where)})`, 5000)
export const inBox = `!!document.activeElement?.closest('.comment-box')`
export const leave = (p) => p.eval(`(document.activeElement.blur(), 1)`)
export const row = (p, n, side = 'additions', sel = 'data-line') => p.eval(`const sr = document.querySelector('.main diffs-container').shadowRoot; const e = [...sr.querySelectorAll('[data-${side}] [${sel}="${n}"]')].find((e) => e.getBoundingClientRect().height); const b = e.getBoundingClientRect(); return [b.left, b.top + b.height / 2, b.width]`)
export const comments = async (p, n) => { let c; for (let i = 0; i < 100 && c?.length !== n; i++) { c = await p.api('/api/comments'); await p.wait(30) } return c }
export const done = async (p, assert) => { assert.deepEqual(p.errors, []); await p.stop() }
