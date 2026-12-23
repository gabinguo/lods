// takes the README's pictures: npm run demo. Needs ffmpeg for the animation.
import { execFileSync } from 'node:child_process'
import { copyFileSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { start } from '../rig.mjs'
import { here, work } from '../fixtures.mjs'
import { fixed, makeRepo } from './repo.mjs'

const media = join(here, '../docs/media')
const repo = join(work, 'demo/tidepool')
const options = { base: 'main', cwd: repo, claude: join(here, 'demo/claude.mjs') }
const row = (p, path) => p.click(`.file-row[title="${path}"], [title="${path}"].file-row, .file-row [title="${path}"]`).catch(() => p.clickText(path.split('/').pop(), '.file-row'))
const remark = 'No upper limit: with 10 retries the last pause is over 8 minutes. Cap it at 30 seconds?'
const comment = async (p) => (await p.api('/api/comments')).find((c) => c.body === remark)
async function agentAnswers(p) {
  writeFileSync(join(repo, 'src/retry.ts'), fixed)
  await p.api(`/api/comments/${(await comment(p)).id}/replies`, 'POST', { author: 'claude', body: 'Done: no pause is longer than `LONGEST`, 30 seconds.' })
}
/** go to the line that sleeps, the way a reader would */
async function toSleep(p) {
  await row(p, 'src/retry.ts')
  await p.until(`document.querySelector('.main diffs-container')?.shadowRoot?.querySelector('[data-line="18"]')`)
  await p.wait(700)
  const at = await p.eval(`const r=document.querySelector('.main diffs-container').shadowRoot.querySelector('[data-line="18"]').getBoundingClientRect(); return [r.left+120,r.top+r.height/2]`)
  await p.click(at[0], at[1])
}

makeRepo(repo)
const frames = join(work, 'demo/frames')
rmSync(frames, { recursive: true, force: true })
mkdirSync(frames, { recursive: true })
const p = await start({ name: 'demo', width: 1160, height: 700, ...options })
await p.api('/api/prefs', 'PUT', { diffStyle: 'unified', askWidth: 340 })
await p.goto()
await p.wait(1200)
const list = []
let n = 0
const hold = async (seconds) => {
  const file = join(frames, `${String(n++).padStart(4, '0')}.png`)
  copyFileSync(await p.shot('frame'), file)
  list.push([file, seconds])
}
const during = async (ms, every = 120) => {
  for (let t = 0; t < ms; t += every) {
    await p.wait(every)
    await hold(every / 1000)
  }
}
const type = async (text) => {
  for (let i = 0; i < text.length; i += 3) {
    await p.type(text.slice(i, i + 3))
    await hold(0.06)
  }
}
await hold(1.2)
for (let i = 0; i < 2; i++) {
  await p.key('v')
  await p.wait(250)
  await hold(0.8)
}
await toSleep(p)
await hold(0.9)
await p.key('c')
await p.until(`document.querySelector('.comment-box textarea')`)
await hold(0.4)
await type(remark)
await hold(0.7)
await p.key('Enter', { shift: true })
await p.wait(400)
await hold(1.3)
await agentAnswers(p)
await p.until(`/Done: no pause/.test(document.querySelector('.main')?.innerText)`)
await p.wait(900)
await hold(2.4)
await p.key('i')
await p.wait(400)
await hold(0.5)
await type('Does this retry a 404?')
await hold(0.3)
await p.key('Enter')
await during(3000)
await hold(2.6)
await p.stop()
writeFileSync(join(frames, 'list.txt'), list.map(([f, s]) => `file '${f}'\nduration ${s}`).join('\n') + `\nfile '${list.at(-1)[0]}'\n`)
execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', join(frames, 'list.txt'), '-vf', 'fps=12,split[a][b];[a]palettegen=max_colors=128:stats_mode=diff[p];[b][p]paletteuse=dither=none:diff_mode=rectangle', '-loop', '0', join(media, 'demo.gif')])

for (const dark of [false, true]) {
  makeRepo(repo)
  const s = await start({ name: 'demo-still', width: 1280, height: 760, scale: 2, dark, ...options })
  await s.api('/api/prefs', 'PUT', { diffStyle: 'split', askWidth: 340 })
  await s.goto()
  await s.wait(1000)
  await s.key('v')
  await s.wait(300)
  await toSleep(s)
  await s.key('c')
  await s.until(`document.querySelector('.comment-box textarea')`)
  await s.type(remark)
  await s.key('Enter', { shift: true })
  await s.wait(400)
  await agentAnswers(s)
  await s.until(`/Done: no pause/.test(document.querySelector('.main')?.innerText)`)
  await s.until(`!document.querySelector('.notice')`)
  await s.wait(400)
  copyFileSync(await s.shot('still'), join(media, dark ? 'review-dark.png' : 'review-light.png'))
  await s.stop()
}
