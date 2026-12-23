import { start } from '../rig.mjs'; import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
const p = await start({ name: 'e2e-round-late' })
await p.api('/api/comments', 'POST', { filePath: 'vite.config.ts', side: 'additions', lineNumber: 6, lineContent: '', body: 'fix it', status: 'open' })
const rounds = async () => (await p.api('/api/patchsets')).length
const copy = async () => { await p.click('.rb-finish'); await p.until(`/Copy 1 unres/.test(document.querySelector('.fp-actions')?.innerText)`); await p.shot('panel'); await p.clickText('Copy 1 unres') }
await copy(); await p.until(`/copied 1 comment.*round 1 marked/.test(document.querySelector('.notice')?.innerText)`); await p.shot('toast')
await copy(); await p.until(`/nothing changed since round 1/.test(document.querySelector('.notice')?.innerText)`); assert.equal(await rounds(), 1, 'copying twice is one round')
// the agent works after the hand-over, and only that shows
const f = p.cwd + '/vite.config.ts'; writeFileSync(f, readFileSync(f, 'utf8').replace('plugins: [react()]', 'plugins: [react({})]'))
await p.click('.pick-view'); await p.clickText('Since round 1', '.menu-item')
await p.until(`document.querySelectorAll('.file-row').length === 1 && document.querySelector('.main .file')?.id === 'file-vite.config.ts'`)
// a copy from the palette is not a hand-over
await p.key('P', { meta: true, shift: true }); await p.type('Copy unres'); await p.key('Enter'); await p.until(`/for an AI agent/.test(document.querySelector('.notice')?.innerText)`); assert.equal(await rounds(), 1)
const skill = readFileSync(new URL('../../skills/lods-finish/SKILL.md', import.meta.url), 'utf8')
assert.ok(skill.indexOf('/api/patchsets') > 0 && skill.indexOf('/api/patchsets') < skill.indexOf('make the change'), 'the skill marks the round before it edits')
assert.deepEqual(p.errors, []); await p.stop()
