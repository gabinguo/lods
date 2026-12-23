import { start } from '../rig.mjs'; import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
const p = await start({ name: 'e2e-h-lands-on-viewed-hunk' })
const file = (n) => p.until(`document.querySelector('.main .file')?.id.endsWith('${n}')`)
const open = async (n) => { await p.key('P', { meta: true }); await p.until(`document.querySelector('dialog[open] input')`); await p.type(n); await p.until(`document.querySelector('dialog[open]').innerText.includes('${n}')`); await p.key('Enter'); await file(n); await p.until(`document.querySelector('.main diffs-container')?.offsetHeight > 100`) }
await open('git.ts'); await p.key('v'); await p.until(`!document.querySelector('.main .file').id.endsWith('git.ts')`)
const f = p.cwd + '/src/git.ts'; const l = readFileSync(f, 'utf8').trimEnd().split('\n'); l[l.length - 2] += ' // edited'; writeFileSync(f, l.join('\n') + '\n')
await p.until(`document.querySelector('.file-row[title="src/git.ts"] .restale')`, 20000)
await p.clickText('git.ts', '.file-row'); await file('git.ts'); await p.until(`/^Hunk/.test(document.querySelector('.ab-hunk').innerText)`)
const [, at, of] = (await p.state()).hunk.match(/(\d+) of (\d+)/).map(Number); assert.equal(at, of, 'a changed file opens at what is new in it')
await p.until(`document.querySelector('.main .scroll').scrollTop > 500`); await p.wait(400)
// back on a hunk read before, h does not take its tick away
await p.key('p'); await p.until(`document.querySelector('.ab-hunk').innerText === 'Hunk ${of - 1} of ${of}'`); const left = (await p.state()).left
await p.key('h'); await p.until(`document.querySelector('.ab-hunk').innerText === 'Hunk ${of} of ${of}'`); assert.match(await p.eval(`document.querySelector('.hunk-progress').innerText`), new RegExp(`${of - 1} of ${of}`))
await p.key('h'); await p.until(`!document.querySelector('.main .file').id.endsWith('git.ts')`); assert.notEqual((await p.state()).left, left)
assert.deepEqual(p.errors, []); await p.stop()
