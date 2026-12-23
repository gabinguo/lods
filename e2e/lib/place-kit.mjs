// what the place tests share: opening files by name, and which lines are on screen
export const kit = (p) => {
  const file = (n) => p.until(`document.querySelector('.main .file')?.id.endsWith('${n}') && document.querySelector('.main diffs-container')?.offsetHeight > 100`)
  const open = async (n) => { await p.key('P', { meta: true }); await p.until(`document.querySelector('dialog[open] input')`); await p.type(n); await p.until(`document.querySelector('dialog[open]').innerText.includes('${n.split('/').pop()}')`); await p.key('Enter'); await file(n) }
  // new-side line numbers on screen, with how far down the view each sits
  const lines = () => p.eval(`const s=document.querySelector('.main .scroll').getBoundingClientRect(); const out={}; for(const r of document.querySelector('.main diffs-container').shadowRoot.querySelectorAll('[data-line]')){const q=r.getBoundingClientRect(); if(r.dataset.lineType==='change-deletion'||r.closest('[data-deletions]')||!q.height||q.top<s.top||q.bottom>s.bottom) continue; out[r.dataset.line]=Math.round(q.top-s.top)} return out`)
  const scroll = () => p.eval(`document.querySelector('.main .scroll').scrollTop`)
  const cursor = () => p.eval(`document.querySelector('.main diffs-container')?.shadowRoot.querySelector('style[data-lods-cursor]')?.textContent.match(/number="(\\d+)"/)?.[1]`)
  const settle = async (ms = 4000) => { let was = null, n = 0; for (const t = Date.now(); Date.now() - t < ms && n < 6; await p.wait(60)) { const now = await scroll().catch(() => null); n = now !== null && now === was ? n + 1 : 0; was = now } }
  const hunk = (n) => p.until(`document.querySelector('.ab-hunk')?.innerText.startsWith('Hunk ${n} ')`)
  const toast = (re) => p.until(`${re}.test(document.querySelector('.notice')?.innerText)`)
  // make an edit on disk and wait until the page shows it
  const edit = async (fn) => { const stat = `document.querySelector('.file-head .delta')?.innerText`; const was = await p.eval(stat); fn(); await p.until(`${stat} && ${stat} !== ${JSON.stringify(was)}`) }
  const command = async (s) => { await p.key('P', { meta: true, shift: true }); await p.until(`document.querySelector('dialog[open] input')`); await p.type(s); await p.wait(100); await p.key('Enter') }
  const view = async (t) => { await p.click('.pick-view'); await p.clickText(t, '.menu-item'); await p.until(`document.querySelector('.main .file')`); await settle() }
  return { file, open, lines, scroll, cursor, settle, hunk, toast, edit, command, view }
}
