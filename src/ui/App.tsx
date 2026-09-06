import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { parsePatchFiles, type FileDiffMetadata } from '@pierre/diffs'
import { Virtualizer } from '@pierre/diffs/react'
import type { Comment, Meta } from '../types'
import { api } from './api'
import { Sidebar } from './components/Sidebar'
import { FileCard } from './components/FileCard'
import { RefPanel } from './components/RefPanel'
import { SymbolMenu } from './components/SymbolMenu'
import { useKeys } from './useKeys'
import { useSymbols } from './useSymbols'
import { jumpHunk, resetHunkCursor, type Cursor } from './hunkNav'
import { fileKey, useFullDiffs } from './useFullDiffs'

export type DiffStyle = 'split' | 'unified'

function Toast({ text, onDone }: { text: string; onDone: () => void }) {
  useEffect(() => {
    const t = setTimeout(onDone, 2500)
    return () => clearTimeout(t)
  }, [text, onDone])
  return <div className="notice">{text}</div>
}

/** Changed lines in a file, used to decide what starts collapsed. */
const changedLines = (f: FileDiffMetadata) => f.hunks.reduce((n, h) => n + h.additionCount + h.deletionCount, 0)

export function App() {
  const [meta, setMeta] = useState<Meta | null>(null)
  const [commit, setCommit] = useState('all')
  const [patch, setPatch] = useState('')
  const [loadingDiff, setLoadingDiff] = useState(true)
  const [comments, setComments] = useState<Comment[]>([])
  const [active, setActive] = useState<string | null>(null)
  const [viewedAll, setViewedAll] = useState<Record<string, string[]>>({})
  const [expanded, setExpanded] = useState<Set<string>>(new Set())
  const [diffStyle, setDiffStyle] = useState<DiffStyle>(() => (localStorage.getItem('diffStyle') as DiffStyle) || 'split')
  const [filter, setFilter] = useState('')
  const [help, setHelp] = useState(false)
  const [toast, setToast] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const cursor = useRef<Cursor | null>(null)
  const [commentAt, setCommentAt] = useState<{ at: Cursor; nonce: number } | null>(null)
  const sym = useSymbols()

  const loadComments = useCallback(() => api.comments().then(setComments).catch(() => {}), [])
  const loadMeta = useCallback(() => api.meta().then(setMeta).catch((e) => setError(String(e))), [])

  useEffect(() => {
    loadMeta()
    loadComments()
    api.viewed().then(setViewedAll).catch(() => {})
  }, [loadMeta, loadComments])

  useEffect(() => {
    setLoadingDiff(true)
    api
      .diff(commit)
      .then((r) => setPatch(r.patch))
      .catch((e) => setToast(String(e).replace(/^Error:\s*\d*\s*/, '')))
      .finally(() => setLoadingDiff(false))
  }, [commit])

  useEffect(() => localStorage.setItem('diffStyle', diffStyle), [diffStyle])
  useEffect(() => resetHunkCursor(document.querySelector<HTMLElement>('.main .scroll')), [filter, patch])

  // Poll comments AND metadata: rounds marked by an agent, new commits and
  // branch changes all happen outside this tab.
  useEffect(() => {
    const t = setInterval(() => {
      loadComments()
      loadMeta()
    }, 3000)
    return () => clearInterval(t)
  }, [loadComments, loadMeta])

  const allFiles = useMemo<FileDiffMetadata[]>(() => {
    if (!patch.trim()) return []
    try {
      return parsePatchFiles(patch)
        .flatMap((p) => p.files)
        .sort((a, b) => a.name.localeCompare(b.name))
    } catch (e) {
      setError(`parse failed: ${e}`)
      return []
    }
  }, [patch])

  // The filter scopes the review itself, not just the sidebar listing.
  const q = filter.trim().toLowerCase()
  const files = useMemo(() => (q ? allFiles.filter((f) => f.name.toLowerCase().includes(q)) : allFiles), [allFiles, q])

  // Rebuild whole-file diffs where possible: a hunk-only diff has no context to
  // expand into, so the "N unmodified lines" separators do nothing.
  const hydrated = useFullDiffs(patch, allFiles, commit)
  const shownFiles = useMemo(
    () => (hydrated.size === 0 ? files : files.map((f) => hydrated.get(fileKey(f)) ?? f)),
    [files, hydrated],
  )

  const collapsed = useMemo(() => {
    const limit = meta?.collapseOver ?? 500
    const set = new Set<string>()
    if (limit > 0) for (const f of allFiles) if (changedLines(f) > limit && !expanded.has(f.name)) set.add(f.name)
    return set
  }, [allFiles, expanded, meta?.collapseOver])

  const visible = useMemo(() => comments.filter((c) => c.commit === commit), [comments, commit])
  // Drafts anywhere, not only in this view: a draft you cannot see is a draft you lose.
  const draftsTotal = useMemo(() => comments.filter((c) => c.status === 'draft').length, [comments])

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

  const hunk = useCallback((d: 1 | -1) => {
    const scroller = document.querySelector<HTMLElement>('.main .scroll')
    if (!scroller) return
    jumpHunk(scroller, d, (c) => {
      cursor.current = c
      setActive(c.path)
    })
  }, [])

  // Progress is remembered per view and kept on the server, so closing the
  // browser or the server does not lose a long review.
  const viewed = useMemo(() => new Set(viewedAll[commit] ?? []), [viewedAll, commit])

  const toggleViewed = useCallback(
    (path: string) => {
      setViewedAll((prev) => {
        const current = new Set(prev[commit] ?? [])
        current.has(path) ? current.delete(path) : current.add(path)
        const next = { ...prev, [commit]: [...current] }
        api.setViewed(commit, next[commit]).catch(() => {})
        return next
      })
    },
    [commit],
  )

  const toggleExpanded = useCallback((path: string) => {
    setExpanded((prev) => {
      const next = new Set(prev)
      next.has(path) ? next.delete(path) : next.add(path)
      return next
    })
  }, [])

  const exportMd = useCallback(() => api.exportMd().then((md) => navigator.clipboard.writeText(md)), [])
  const markReviewed = useCallback(() => api.markRound().then(() => loadMeta()), [loadMeta])
  const submitReview = useCallback(
    () =>
      api.submitReview().then(({ published }) => {
        loadComments()
        setToast(published ? `submitted ${published} comment${published > 1 ? 's' : ''}` : 'no drafts to submit')
      }),
    [loadComments],
  )
  const changeBase = useCallback(
    (next: string | null) =>
      api
        .setBase(next)
        .then(() => {
          setCommit('all')
          return loadMeta()
        })
        .catch((e) => setToast(String(e).replace(/^Error:\s*\d*\s*/, ''))),
    [loadMeta],
  )

  // Comment where the reviewer actually is, without hunting for a hover target.
  const commentHere = useCallback(() => {
    const at = cursor.current
    if (!at) return setToast('press n to move to a change first')
    scrollTo(at.path)
    setCommentAt({ at, nonce: Date.now() })
  }, [scrollTo])

  useKeys(
    useMemo(
      () => ({
        j: () => step(1),
        k: () => step(-1),
        n: () => hunk(1),
        p: () => hunk(-1),
        c: commentHere,
        v: () => active && toggleViewed(active),
        s: () => setDiffStyle((s) => (s === 'split' ? 'unified' : 'split')),
        e: exportMd,
        m: markReviewed,
        S: submitReview,
        '/': () => document.querySelector<HTMLInputElement>('.file-filter')?.focus(),
        '?': () => setHelp((h) => !h),
        Escape: () => (help ? setHelp(false) : sym.close()),
        Backspace: sym.back,
      }),
      [step, hunk, commentHere, active, toggleViewed, exportMd, markReviewed, submitReview, help, sym.close, sym.back],
    ),
  )

  const upsert = (c: Comment) =>
    setComments((prev) => (prev.some((x) => x.id === c.id) ? prev.map((x) => (x.id === c.id ? c : x)) : [...prev, c]))

  if (error) return <div className="center error">{error}</div>
  if (!meta) return <div className="center">Loading…</div>

  const emptyMessage = () => {
    if (loadingDiff) return 'Loading diff…'
    if (q && allFiles.length) return `No file matches “${filter}”. ${allFiles.length} files in this review.`
    const round = /^since:?(\d+)?/.exec(commit)
    if (round) {
      const n = round[1] ? Number(round[1]) : meta.patchsets.at(-1)?.n
      const ps = meta.patchsets.find((p) => p.n === n)
      return ps ? `Nothing has changed since round ${ps.n}, marked ${ago(ps.at)}.` : 'Nothing has changed since that round.'
    }
    return meta.base ? `No changes between ${meta.base} and the working tree.` : 'No uncommitted changes.'
  }

  return (
    <div className="app">
      <Sidebar
        meta={meta}
        commit={commit}
        onCommit={(c) => {
          setCommit(c)
          setActive(null)
          cursor.current = null
          resetHunkCursor(document.querySelector<HTMLElement>('.main .scroll'))
        }}
        files={files}
        totalFiles={allFiles.length}
        active={active}
        viewed={viewed}
        comments={visible}
        draftsTotal={draftsTotal}
        draftsHere={visible.filter((c) => c.status === 'draft').length}
        onFile={scrollTo}
        diffStyle={diffStyle}
        onDiffStyle={setDiffStyle}
        onExport={exportMd}
        onMarkReviewed={markReviewed}
        onSubmitReview={submitReview}
        onBase={changeBase}
        filter={filter}
        onFilter={setFilter}
      />
      <main className="main">
        {files.length === 0 ? (
          <div className="center">{emptyMessage()}</div>
        ) : (
          <Virtualizer className="scroll" contentClassName="content">
            {shownFiles.map((f) => (
              <FileCard
                // Remount when a file is upgraded from hunk-only to whole-file:
                // the renderer does not re-process a fileDiff changed in place.
                key={`${commit}:${f.name}:${f.isPartial ? 'part' : 'full'}`}
                file={f}
                languages={meta.languages}
                diagnostics={meta.diagnostics}
                // The reference panel eats half the width; split view there is unreadable.
                diffStyle={sym.current ? 'unified' : diffStyle}
                viewed={viewed.has(f.name)}
                collapsed={collapsed.has(f.name)}
                changedLines={changedLines(f)}
                onExpand={() => toggleExpanded(f.name)}
                onToggleViewed={() => toggleViewed(f.name)}
                comments={visible.filter((c) => c.filePath === f.name)}
                commentAt={commentAt?.at.path === f.name ? commentAt : null}
                onAdd={(c) => api.addComment({ ...c, commit }).then(upsert)}
                onUpdate={(id, fields) => api.updateComment(id, fields).then(upsert)}
                onReply={(id, body) => api.reply(id, body).then(upsert)}
                onDelete={(id) => api.deleteComment(id).then(() => setComments((p) => p.filter((c) => c.id !== id)))}
                onCursor={(c) => (cursor.current = c)}
                onTokenClick={sym.tokenClick}
                onTokenEnter={sym.tokenEnter}
                onTokenLeave={sym.tokenLeave}
                onTokenMenu={sym.openMenu}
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
          onTokenMenu={sym.openMenu}
        />
      )}
      {sym.menu && (
        <SymbolMenu
          at={sym.menu}
          onDefinition={() => {
            sym.lookup('definition', sym.menu!)
            sym.closeMenu()
          }}
          onReferences={() => {
            sym.lookup('references', sym.menu!)
            sym.closeMenu()
          }}
          onClose={sym.closeMenu}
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
          <table>
            <tbody>
              <tr><td><kbd>j</kbd> / <kbd>k</kbd></td><td>next / previous file</td></tr>
              <tr><td><kbd>n</kbd> / <kbd>p</kbd></td><td>next / previous change block</td></tr>
              <tr><td><kbd>c</kbd></td><td>comment on the current change</td></tr>
              <tr><td><kbd>v</kbd></td><td>toggle viewed on current file</td></tr>
              <tr><td><kbd>/</kbd></td><td>filter files</td></tr>
              <tr><td><kbd>m</kbd></td><td>mark a review round (enables “since round N”)</td></tr>
              <tr><td><kbd>S</kbd></td><td>submit review (publish all drafts)</td></tr>
              <tr><td><kbd>s</kbd></td><td>split / unified</td></tr>
              <tr><td><kbd>e</kbd></td><td>copy all comments as markdown</td></tr>
              <tr><td><kbd>⌘↵</kbd></td><td>submit comment</td></tr>
              <tr><td><kbd>⌘</kbd>+click</td><td>go to definition, or references when already on it</td></tr>
              <tr><td><kbd>⌥</kbd>+click</td><td>find references</td></tr>
              <tr><td>right-click</td><td>definition, references, copy location</td></tr>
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

export const ago = (t: number) => {
  const m = Math.round((Date.now() - t) / 60000)
  return m < 1 ? 'just now' : m < 60 ? `${m}m ago` : m < 1440 ? `${Math.floor(m / 60)}h ago` : `${Math.floor(m / 1440)}d ago`
}
