import { useCallback, useEffect, useMemo, useState } from 'react'
import { parsePatchFiles, type FileDiffMetadata } from '@pierre/diffs'
import { Virtualizer } from '@pierre/diffs/react'
import type { Comment, Meta } from '../types'
import { api } from './api'
import { Sidebar } from './components/Sidebar'
import { FileCard } from './components/FileCard'
import { useKeys } from './useKeys'
import { useSymbols } from './useSymbols'
import { jumpHunk } from './hunkNav'
import { RefPanel } from './components/RefPanel'

export type DiffStyle = 'split' | 'unified'

function Toast({ text, onDone }: { text: string; onDone: () => void }) {
  useEffect(() => {
    const t = setTimeout(onDone, 2500)
    return () => clearTimeout(t)
  }, [text, onDone])
  return <div className="notice">{text}</div>
}

export function App() {
  const [meta, setMeta] = useState<Meta | null>(null)
  const [commit, setCommit] = useState('all')
  const [patch, setPatch] = useState('')
  const [comments, setComments] = useState<Comment[]>([])
  const [active, setActive] = useState<string | null>(null)
  const [viewed, setViewed] = useState<Set<string>>(new Set())
  const [diffStyle, setDiffStyle] = useState<DiffStyle>(() => (localStorage.getItem('diffStyle') as DiffStyle) || 'split')
  const [help, setHelp] = useState(false)
  const [filter, setFilter] = useState('')
  const [toast, setToast] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const sym = useSymbols()

  useEffect(() => {
    api.meta().then(setMeta).catch((e) => setError(String(e)))
    api.comments().then(setComments)
  }, [])
  useEffect(() => {
    api.diff(commit).then((r) => setPatch(r.patch)).catch((e) => setError(String(e)))
  }, [commit])
  useEffect(() => localStorage.setItem('diffStyle', diffStyle), [diffStyle])

  // Poll so agent replies/resolves show up without reload.
  useEffect(() => {
    const t = setInterval(() => api.comments().then(setComments).catch(() => {}), 3000)
    return () => clearInterval(t)
  }, [])

  const files = useMemo<FileDiffMetadata[]>(() => {
    if (!patch.trim()) return []
    try {
      return parsePatchFiles(patch).flatMap((p) => p.files).sort((a, b) => a.name.localeCompare(b.name))
    } catch (e) {
      setError(`parse failed: ${e}`)
      return []
    }
  }, [patch])

  // Comments for the current view (per-commit, or the whole range).
  const visible = useMemo(() => comments.filter((c) => c.commit === commit), [comments, commit])

  const scrollTo = useCallback((path: string) => {
    setActive(path)
    document.getElementById(`file-${path}`)?.scrollIntoView({ block: 'start' })
  }, [])

  const step = useCallback(
    (d: 1 | -1) => {
      if (!files.length) return
      const i = files.findIndex((f) => f.name === active)
      scrollTo(files[Math.min(files.length - 1, Math.max(0, i + d))].name)
    },
    [files, active, scrollTo],
  )

  const toggleViewed = useCallback((path: string) => {
    setViewed((prev) => {
      const next = new Set(prev)
      next.has(path) ? next.delete(path) : next.add(path)
      return next
    })
  }, [])

  const exportMd = () => api.exportMd().then((md) => navigator.clipboard.writeText(md))
  const markReviewed = () => api.markRound().then((ps) => setMeta((m) => (m ? { ...m, patchsets: [...m.patchsets, ps] } : m)))
  const submitReview = () =>
    api.submitReview().then(({ published }) => {
      if (published) api.comments().then(setComments)
      setToast(published ? `submitted ${published} comment${published > 1 ? 's' : ''}` : 'no drafts to submit')
    })
  const hunk = (d: 1 | -1) => {
    const scroller = document.querySelector<HTMLElement>('.main .scroll')
    if (scroller) jumpHunk(scroller, d, setActive)
  }

  useKeys(
    useMemo(
      () => ({
        j: () => step(1),
        k: () => step(-1),
        v: () => active && toggleViewed(active),
        s: () => setDiffStyle((s) => (s === 'split' ? 'unified' : 'split')),
        e: exportMd,
        n: () => hunk(1),
        p: () => hunk(-1),
        m: markReviewed,
        S: submitReview,
        '/': () => document.querySelector<HTMLInputElement>('.file-filter')?.focus(),
        '?': () => setHelp((h) => !h),
        Escape: () => (help ? setHelp(false) : sym.close()),
        Backspace: sym.back,
      }),
      [step, active, toggleViewed, help, sym.close, sym.back],
    ),
  )

  const upsert = (c: Comment) => setComments((prev) => (prev.some((x) => x.id === c.id) ? prev.map((x) => (x.id === c.id ? c : x)) : [...prev, c]))

  if (error) return <div className="center error">{error}</div>
  if (!meta) return <div className="center">Loading…</div>

  return (
    <div className="app">
      <Sidebar
        meta={meta}
        commit={commit}
        onCommit={(c) => { setCommit(c); setActive(null) }}
        files={files}
        active={active}
        viewed={viewed}
        comments={visible}
        onFile={scrollTo}
        diffStyle={diffStyle}
        onDiffStyle={setDiffStyle}
        onExport={exportMd}
        onMarkReviewed={markReviewed}
        onSubmitReview={submitReview}
        filter={filter}
        onFilter={setFilter}
      />
      <main className="main">
        {files.length === 0 ? (
          <div className="center">No changes.</div>
        ) : (
          <Virtualizer className="scroll" contentClassName="content">
            {files.map((f) => (
              <FileCard
                key={`${commit}:${f.name}`}
                file={f}
                languages={meta.languages}
                diffStyle={diffStyle}
                viewed={viewed.has(f.name)}
                onToggleViewed={() => toggleViewed(f.name)}
                comments={visible.filter((c) => c.filePath === f.name)}
                onAdd={(c) => api.addComment({ ...c, commit }).then(upsert)}
                onUpdate={(id, fields) => api.updateComment(id, fields).then(upsert)}
                onReply={(id, body) => api.reply(id, body).then(upsert)}
                onDelete={(id) => api.deleteComment(id).then(() => setComments((p) => p.filter((c) => c.id !== id)))}
                onTokenClick={sym.tokenClick}
                onTokenEnter={sym.tokenEnter}
                onTokenLeave={sym.tokenLeave}
              />
            ))}
          </Virtualizer>
        )}
      </main>
      {sym.current && (
        <RefPanel
          target={sym.current}
          depth={sym.depth}
          onBack={sym.back}
          onClose={sym.close}
          onSelect={sym.select}
          onTokenClick={sym.tokenClick}
          onTokenEnter={sym.tokenEnter}
          onTokenLeave={sym.tokenLeave}
        />
      )}
      {sym.hover && (
        <div className="hover-card" style={{ left: sym.hover.x, top: sym.hover.y }}>
          <pre>{sym.hover.text}</pre>
          {sym.hover.docs && <div className="dim">{sym.hover.docs}</div>}
        </div>
      )}
      {sym.notice && <div className="notice">{sym.notice}</div>}
      {toast && <Toast text={toast} onDone={() => setToast(null)} />}
      {help && (
        <div className="help" onClick={() => setHelp(false)}>
          <table className="help-card">
            <tbody>
              <tr><td><kbd>j</kbd> / <kbd>k</kbd></td><td>next / previous file</td></tr>
              <tr><td><kbd>n</kbd> / <kbd>p</kbd></td><td>next / previous change block</td></tr>
              <tr><td><kbd>v</kbd></td><td>toggle viewed on current file</td></tr>
              <tr><td><kbd>/</kbd></td><td>filter files</td></tr>
              <tr><td><kbd>m</kbd></td><td>mark a review round (enables “since round N”)</td></tr>
              <tr><td><kbd>S</kbd></td><td>submit review (publish all drafts)</td></tr>
              <tr><td><kbd>s</kbd></td><td>split / unified</td></tr>
              <tr><td><kbd>e</kbd></td><td>copy all comments as markdown</td></tr>
              <tr><td><kbd>⌘↵</kbd></td><td>submit comment</td></tr>
              <tr><td><kbd>⌘</kbd>+click</td><td>go to definition (opens Reference panel)</td></tr>
              <tr><td><kbd>⌥</kbd>+click</td><td>find references</td></tr>
              <tr><td>hover</td><td>type info</td></tr>
              <tr><td><kbd>⌫</kbd> / <kbd>Esc</kbd></td><td>back / close Reference panel</td></tr>
              <tr><td><kbd>?</kbd></td><td>this help</td></tr>
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
