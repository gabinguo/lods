import { start } from '../rig.mjs'; import assert from 'node:assert/strict'
const p = await start({ name: 'e2e-commit-by-commit' })
const [newest, , , oldest] = (await p.api('/api/meta')).commits
const pick = async (sha) => { await p.click('.pick-view'); await p.clickText(sha, '.menu-item'); await p.until(`document.querySelector('.pick-view').innerText.includes('Commit ${sha}') && document.querySelector('.ab-go')`) }
const readAll = async (sha) => { for (let i = 0; i < 80; i++) { await p.until(`document.querySelector('.main .file')`); if (!(await p.eval(`document.querySelector('.pick-view').innerText.includes('${sha}') && !document.querySelector('.rb-finish-panel')`))) return; await p.key('v') } throw new Error('never left ' + sha) }
await pick(newest.short)
assert.ok(await p.eval(`document.querySelector('.side-commit').innerText.includes(${JSON.stringify(newest.subject.slice(0, 40))})`), 'the subject is on the page')
await p.shot('commit'); await readAll(newest.short)
// from the newest there is no newer one: the oldest not read comes next, with the cursor on its first change
await p.until(`document.querySelector('.pick-view').innerText.includes('Commit ${oldest.short}') && /Hunk 1 of/.test(document.querySelector('.ab-hunk').innerText)`)
await p.click('.pick-view'); await p.shot('menu')
assert.deepEqual(await p.eval(`[...document.querySelectorAll('.menu-item')].filter(e => e.querySelector('.menu-sub')?.innerText.startsWith('viewed')).map(e => e.querySelector('.menu-sha').innerText)`), [newest.short], 'only the commit read is ticked')
await p.key('Escape')
await p.until(`!document.querySelector('.rb-menu')`)
// two quick presses at the end must not tick the next commit's files, nor finish it
for (const c of (await p.api('/api/meta')).commits.slice(1).reverse()) await readAll(c.short)
await p.until(`document.querySelector('.rb-finish-panel')`) // nothing left: the review ends
await p.key('Escape'); await p.goto(); await p.click('.pick-view')
assert.equal(await p.eval(`document.querySelectorAll('.menu-read').length`), 4, 'kept over a reload')
await p.key('Escape'); await pick(newest.short); await p.until(`document.querySelector('.ab-viewed') && document.querySelector('.main .file')`); await p.key('v'); await p.until(`!document.querySelector('.ab-viewed')`); await p.click('.pick-view')
assert.equal(await p.eval(`document.querySelectorAll('.menu-read').length`), 3, 'unticking a file takes the tick off its commit')
assert.deepEqual(p.errors, []); await p.stop()
