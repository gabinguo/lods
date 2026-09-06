import { useCallback, useEffect, useMemo, useState } from 'react'
import { parsePatchFiles, type FileDiffMetadata } from '@pierre/diffs'
import { Virtualizer } from '@pierre/diffs/react'
import type { Comment, Meta } from '../types'
import { api } from './api'
import { Sidebar } from './components/Sidebar'
import { FileCard } from './components/FileCard'
import { useKeys } from './useKeys'

export type DiffStyle = 'split' | 'unified'

export function App() {
  const [meta, setMeta] = useState<Meta | null>(null)
  const [commit, setCommit] = useState('all')
  const [patch, setPatch] = useState('')
  const [comments, setComments] = useState<Comment[]>([])
  const [active, setActive] = useState<string | null>(null)
  const [viewed, setViewed] = useState<Set<string>>(new Set())
  const [diffStyle, setDiffStyle] = useState<DiffStyle>(() => (localStorage.getItem('diffStyle') as DiffStyle) || 'split')
  const [help, setHelp] = useState(false)
  const [error, setError] = useState<string | null>(null)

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
    const t = setInterval(() => api.comments().then(setComments), 3000)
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

  useKeys(
    useMemo(
      () => ({
        j: () => step(1),
        k: () => step(-1),
        v: () => active && toggleViewed(active),
        s: () => setDiffStyle((s) => (s === 'split' ? 'unified' : 'split')),
        e: exportMd,
        '?': () => setHelp((h) => !h),
        Escape: () => setHelp(false),
      }),
      [step, active, toggleViewed],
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
                diffStyle={diffStyle}
                viewed={viewed.has(f.name)}
                onToggleViewed={() => toggleViewed(f.name)}
                comments={visible.filter((c) => c.filePath === f.name)}
                onAdd={(c) => api.addComment({ ...c, commit }).then(upsert)}
                onUpdate={(id, fields) => api.updateComment(id, fields).then(upsert)}
                onReply={(id, body) => api.reply(id, body).then(upsert)}
                onDelete={(id) => api.deleteComment(id).then(() => setComments((p) => p.filter((c) => c.id !== id)))}
              />
            ))}
          </Virtualizer>
        )}
      </main>
      {help && (
        <div className="help" onClick={() => setHelp(false)}>
          <table>
            <tbody>
              <tr><td><kbd>j</kbd> / <kbd>k</kbd></td><td>next / previous file</td></tr>
              <tr><td><kbd>v</kbd></td><td>toggle viewed on current file</td></tr>
              <tr><td><kbd>s</kbd></td><td>split / unified</td></tr>
              <tr><td><kbd>e</kbd></td><td>copy all comments as markdown</td></tr>
              <tr><td><kbd>⌘↵</kbd></td><td>submit comment</td></tr>
              <tr><td><kbd>?</kbd></td><td>this help</td></tr>
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
