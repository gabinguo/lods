export { start } from '../rig.mjs'
// find a token's screen point in main or ref
export const tok = (p, scope, line, word, side) => p.eval(`const h=document.querySelector('${scope} diffs-container'); const r=h.shadowRoot; const rows=[...r.querySelectorAll('[data-line="${line}"]')].filter(e=>${side? `e.closest('[data-${side}]')`:'true'}); const row=rows.at(-1); if(!row) return null; row.scrollIntoView({block:'center'}); await new Promise(r=>setTimeout(r,300)); const w=document.createTreeWalker(row,4); let n; while(n=w.nextNode()){const i=n.data.indexOf(${JSON.stringify(word)}); if(i>=0){const g=document.createRange(); g.setStart(n,i); g.setEnd(n,i+${word.length}); const b=g.getBoundingClientRect(); return [b.left+b.width/2,b.top+b.height/2]}} return null`)
export const text = (p, sel) => p.eval(`document.querySelector(${JSON.stringify(sel)})?.innerText ?? ''`)
/** quick open a file by name and wait for it: in the diff, or in the Reference panel */
export const open = async (p, name, where = '.main .file') => {
  await p.key('P', { meta: true }); await p.until(`document.querySelector('dialog[open] input')`); await p.type(name.split('/').pop()); await p.wait(250); await p.key('Enter')
  await p.until(where === '.main .file' ? `document.querySelector('.main .file')?.id.endsWith(${JSON.stringify(name)}) && document.querySelector('.main diffs-container')?.shadowRoot.querySelector('[data-line]')` : `document.querySelector('.ref-path')?.innerText.includes(${JSON.stringify(name)}) && document.querySelector('.ref-panel diffs-container')?.shadowRoot.querySelector('[data-line]')`)
  // the whole-file version replaces the first one
  if (where === '.main .file') await p.until(`document.querySelector('[aria-label^="Show every line"]')`, 30000).catch(() => {})
}
/** click a word on a line; o is the click's modifiers */
export const on = async (p, scope, line, word, side, o) => { let t; for (let i = 0; i < 40 && !t; i++) { t = await tok(p, scope, line, word, side); if (!t) await p.wait(100) } if (!t) throw new Error(`no ${word} on ${line}`); if (o) {
  // rows still settling move under the pointer: click once the word holds still
  for (let i = 0; i < 40; i++) { await p.wait(150); const n = await tok(p, scope, line, word, side); if (n && n[0] === t[0] && n[1] === t[1]) break; t = n ?? t }
  await p.click(t[0], t[1], o) } return t }
/** put an answer in the panel as if Claude had given it, then open the panel */
export const answered = async (p, answer) => {
  const m = await p.api('/api/meta'); const chat = { turns: [{ question: 'where?', answer }] }
  // before the page's own scripts: a page going away writes what it holds
  const { identifier } = await p.cdp('Page.addScriptToEvaluateOnNewDocument', { source: `sessionStorage.setItem(${JSON.stringify(`lods:ask:${m.repoName}:${m.branch}`)}, ${JSON.stringify(JSON.stringify(chat))})` })
  await p.goto(); await p.cdp('Page.removeScriptToEvaluateOnNewDocument', { identifier }); await p.key('i'); await p.until(`document.querySelector('.ask-answer')`)
}
