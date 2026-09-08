import { Component, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { parsePatchFiles, type FileDiffMetadata } from '@pierre/diffs'
import { Virtualizer } from '@pierre/diffs/react'
import type { Comment, Meta } from '../types'
import { api } from './api'
import { Sidebar, type View } from './components/Sidebar'
import { StatusBar } from './components/StatusBar'
import { Palette, type Command } from './components/Palette'
import { FileCard } from './components/FileCard'
import { RefPanel } from './components/RefPanel'
import { SymbolMenu } from './components/SymbolMenu'
import { useKeys } from './useKeys'
import { useSymbols } from './useSymbols'
import { jumpHunk, resetHunkCursor, revealComment, type Cursor } from './hunkNav'
import { fileKey, useFullDiffs } from './useFullDiffs'
import { useStored } from './useStored'
import { ago } from './ago'
import { Settings } from './components/Settings'
import { Thread } from './components/Thread'
import { Overlay } from './components/Overlay'
import { Logo } from './components/Logo'
import { DEFAULT_CODE_THEME, type CodeTheme, type ThemeChoice } from './components/theme'

export type DiffStyle = 'split' | 'unified'

function Toast({ text, onDone }: { text: string; onDone: () => void }) {
  // The timer keys on the text alone. Including onDone restarted it on every
  // render — a toast stayed up for as long as the reviewer kept working.
  const done = useRef(onDone)
  done.current = onDone
  useEffect(() => {
    const t = setTimeout(() => done.current(), 2500)
    return () => clearTimeout(t)
  }, [text])
  // Announced, not just shown: submitting a review is the most consequential
  // action here and it must not be a pill that only sighted users catch.
  return <div className="notice" role="status" aria-live="polite">{text}</div>
}

/** The shape of what is loading, not a spinner: the cards land where the bars were. */
function DiffSkeleton() {
  return (
    <div className="skeleton" aria-busy="true" aria-label="Loading diff">
      {[42, 28, 36].map((rows, i) => (
        <div className="skel-file" key={i}>
          <div className="skel-head">
            <div className="skel-bar" style={{ width: `${rows}%` }} />
            <div className="skel-bar" style={{ width: 48, marginLeft: 'auto' }} />
          </div>
          <div className="skel-body">
            {[86, 64, 92, 48, 74].map((w, j) => (
              <div className="skel-bar" style={{ width: `${w}%` }} key={j} />
            ))}
          </div>
        </div>
      ))}
    </div>
  )
}

/** The diff renderer throws on diffs it cannot pair up. Without this, one such
 *  file takes the whole review down; with it, you lose that card and nothing else. */
class FileBoundary extends Component<{ name: string; children: ReactNode }, { err: Error | null }> {
  state = { err: null as Error | null }
  static getDerivedStateFromError = (err: Error) => ({ err })
  render() {
    if (!this.state.err) return this.props.children
    return (
      <div className="file" id={`file-${this.props.name}`}>
        <div className="file-collapsed">
          <span className="mono">{this.props.name}</span>
          <span className="dim">could not be rendered: {this.state.err.message}</span>
        </div>
      </div>
    )
  }
}

/** Nothing to review is a normal outcome, not a failure. Say what happened and what moves next. */
function Empty({ title, hint }: { title: string; hint?: string }) {
  return (
    <div className="empty">
      <div className="empty-inner">
        <Logo size={34} />
        <strong>{title}</strong>
        {hint && <p>{hint}</p>}
      </div>
    </div>
  )
}

/**
 * Is this comment's line inside a hunk this file prints? A hunk header covers
 * every line it shows on each side, context included. Used only to decide
 * where the ] / [ walk stops — a "no" is never allowed to block a jump the
 * reviewer asked for by name, because being wrong here would make a comment
 * they can plainly see unreachable.
 */
const inHunk = (f: FileDiffMetadata, c: Comment) =>
  f.hunks.some((h) => {
    const start = c.side === 'additions' ? h.additionStart : h.deletionStart
    const count = c.side === 'additions' ? h.additionCount : h.deletionCount
    return c.lineNumber >= start && c.lineNumber < start + count
  })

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
  // A fold-everything broadcast. Nonce-keyed so repeating the same request
  // still reaches files reopened by hand since the last one.
  const [foldAll, setFoldAll] = useState<{ folded: boolean; nonce: number } | null>(null)
  const [diffStyle, setDiffStyle] = useStored<DiffStyle>('diffStyle', 'split')
  const [theme, setTheme] = useStored<ThemeChoice>('theme', 'system')
  const [sideView, setSideView] = useStored<View>('sidebarView', 'files')
  const [sideOpen, setSideOpen] = useStored('sideOpen', true)
  // null means "whatever .lods.json says". These are the reviewer's own
  // override of a committed project value, so they live in this browser only.
  const [diagnosticsPref, setDiagnosticsPref] = useStored<boolean | null>('diagnostics', null)
  const [collapsePref, setCollapsePref] = useStored<number | null>('collapseOver', null)
  const [codeTheme, setCodeTheme] = useStored<CodeTheme>('codeTheme', DEFAULT_CODE_THEME)
  const [settings, setSettings] = useState(false)
  const [filter, setFilter] = useState('')
  const [help, setHelp] = useState(false)
  const [toast, setToast] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  // The server is a process in someone's terminal; Ctrl-C there must not leave
  // a tab that looks live. Polls stay silent about a blip, the strip says so.
  const [offline, setOffline] = useState(false)
  const cursor = useRef<Cursor | null>(null)
  const [commentAt, setCommentAt] = useState<{ at: Cursor; nonce: number } | null>(null)
  const sym = useSymbols()

  // The poll below runs whether or not anything changed, and a fresh array from
  // the server is always a new reference: storing it re-renders every file card,
  // which the diff renderer repaints. Keep the old value when the data is equal
  // and React skips the render entirely.
  const unchanged = <T,>(next: T) => (prev: T | null) => (JSON.stringify(prev) === JSON.stringify(next) ? (prev as T) : next)
  const loadComments = useCallback(() => api.comments().then((c) => setComments(unchanged(c))).catch(() => {}), [])
  // Only the very first load can fail into the error screen. Once a review is
  // on screen a dropped poll — a server restart, a sleeping laptop — must not
  // wipe it: the reviewer would lose their place and any open comment box.
  const everLoaded = useRef(false)
  const loadMeta = useCallback(
    () =>
      api
        .meta()
        .then((m) => {
          everLoaded.current = true
          setMeta(unchanged(m))
          setError(null)
          setOffline(false)
        })
        .catch((e) => {
          if (!everLoaded.current) setError(String(e))
          else setOffline(true)
        }),
    [],
  )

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

  // 'system' removes the attribute rather than setting it, so the stylesheet's
  // prefers-color-scheme query is what answers, and it keeps answering as the
  // OS flips at dusk without this tab reloading.
  useEffect(() => {
    if (theme === 'system') document.documentElement.removeAttribute('data-theme')
    else document.documentElement.setAttribute('data-theme', theme)
  }, [theme])
  useEffect(() => resetHunkCursor(document.querySelector<HTMLElement>('.main .scroll')), [filter, patch])

  // Poll comments AND metadata: rounds marked by an agent, new commits and
  // branch changes all happen outside this tab. Every /api/meta costs several
  // git subprocesses, so a backgrounded tab stops asking and catches up the
  // moment it is looked at again — a review left open all afternoon should not
  // be running git twenty times a minute behind another window.
  useEffect(() => {
    const refresh = () => {
      loadComments()
      loadMeta()
    }
    // Hidden does not mean asleep: some embedders report a tab hidden for its
    // whole life, and a review that silently stops updating is worse than the
    // git subprocesses it saves. Behind another window it drops to every 30s.
    let ticks = 0
    const t = setInterval(() => {
      if (!document.hidden || ++ticks % 10 === 0) refresh()
    }, 3000)
    const onShow = () => !document.hidden && refresh()
    document.addEventListener('visibilitychange', onShow)
    return () => {
      clearInterval(t)
      document.removeEventListener('visibilitychange', onShow)
    }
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
    const limit = collapsePref ?? meta?.collapseOver ?? 500
    const set = new Set<string>()
    if (limit > 0) for (const f of allFiles) if (changedLines(f) > limit && !expanded.has(f.name)) set.add(f.name)
    return set
  }, [allFiles, expanded, collapsePref, meta?.collapseOver])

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

  // Comments in reading order — file order first, then line — so ] and [ walk
  // the review the way the eye does rather than the order they were written in.
  // Comments the diff cannot show are left out: a comment written against a
  // line that is no longer in this range has no row to sit on, and stopping on
  // it looks exactly like the key not working.
  const commentOrder = useMemo(() => {
    const byFile = new Map<string, Comment[]>()
    for (const c of visible) {
      const list = byFile.get(c.filePath)
      list ? list.push(c) : byFile.set(c.filePath, [c])
    }
    return shownFiles.flatMap((f) => {
      const own = (byFile.get(f.name) ?? []).sort((a, b) => a.lineNumber - b.lineNumber)
      // Prefer the ones this diff certainly renders, but never drop the file's
      // comments wholesale: a hunk range we read wrong would silently make
      // them all unwalkable.
      const printed = own.filter((c) => inHunk(f, c))
      return printed.length ? printed : own
    })
  }, [visible, shownFiles])

  // Where the walk is, by id rather than by index: comments arrive and get
  // resolved while you read, and an index into a list that changed under you
  // jumps somewhere arbitrary.
  const [lastComment, setLastComment] = useState<string | null>(null)
  // A file folded, marked viewed, or collapsed for size still holds comments.
  // Jumping to one opens the file first — landing on a closed summary row is
  // the same as not jumping at all. The id rides along so the file's own
  // header nav carries on from the thread you landed on rather than restarting.
  const [revealFile, setRevealFile] = useState<{ path: string; id: string; nonce: number } | null>(null)
  const jumpComment = useCallback(
    (d: 1 | -1, id?: string) => {
      // Only the walk needs somewhere to walk. Naming one directly must still
      // work when this view renders none of them — that is exactly the case
      // where the thread has nowhere to sit and has to open on its own.
      if (!id && !commentOrder.length) return setToast('no comments in this view')
      // Walking is for work still to do, so resolved threads are stepped over —
      // unless that is all there is, when skipping everything would look like a
      // broken key. Naming one directly always finds it, resolved or not.
      const unresolved = commentOrder.filter((c) => c.status !== 'resolved')
      const order = id ? commentOrder : unresolved.length ? unresolved : commentOrder
      let i = order.findIndex((c) => c.id === (id ?? lastComment))
      if (id) {
        // Named directly — a header chevron, the picker, the sidebar badge.
        // Go there even if the walk skipped it: the reviewer is pointing at a
        // comment they can see, and refusing to move would be the bug.
        if (i < 0) {
          const named = comments.find((c) => c.id === id)
          if (!named) return setToast('that comment is no longer here')
          setLastComment(named.id)
          setActive(named.filePath)
          setExpanded((prev) => (prev.has(named.filePath) ? prev : new Set(prev).add(named.filePath)))
          setRevealFile({ path: named.filePath, id: named.id, nonce: Date.now() })
          return revealComment(named.filePath, named.id, () => setOrphan(named))
        }
      } else {
        i = i < 0 ? (d === 1 ? 0 : order.length - 1) : (i + d + order.length) % order.length
      }
      const c = order[i]
      setLastComment(c.id)
      setActive(c.filePath)
      setExpanded((prev) => (prev.has(c.filePath) ? prev : new Set(prev).add(c.filePath)))
      setRevealFile({ path: c.filePath, id: c.id, nonce: Date.now() })
      revealComment(c.filePath, c.id, () => setOrphan(c))
    },
    [commentOrder, comments, lastComment],
  )

  // A comment written in another view (another commit, another round) has no
  // row here. Switch to the view that owns it, then jump once the diff for it
  // has landed — revealComment only retries for a few frames, far less than a
  // fetch takes.
  // A comment whose line this diff no longer contains. The thread is still the
  // reviewer's work — it opens here, with the code it was written against, so
  // rewritten lines never swallow the thinking that went into them.
  const [orphan, setOrphan] = useState<Comment | null>(null)
  const [pendingJump, setPendingJump] = useState<string | null>(null)
  useEffect(() => {
    if (!pendingJump || loadingDiff) return
    const id = pendingJump
    setPendingJump(null)
    jumpComment(1, id)
  }, [pendingJump, loadingDiff, jumpComment])

  const goToComment = useCallback(
    (id: string) => {
      const c = comments.find((x) => x.id === id)
      if (c && c.commit !== commit) {
        setCommit(c.commit)
        setActive(null)
        cursor.current = null
        return setPendingJump(id)
      }
      jumpComment(1, id)
    },
    [comments, commit, jumpComment],
  )

  // Progress is remembered per view and kept on the server, so closing the
  // browser or the server does not lose a long review. The key carries the
  // branch and base too: the same file in another branch's review is a
  // different file, and must not show up as already viewed.
  const viewKey = `${meta?.branch ?? ''}@${meta?.base ?? 'HEAD'}/${commit}`
  const viewed = useMemo(() => new Set(viewedAll[viewKey] ?? []), [viewedAll, viewKey])

  const toggleViewed = useCallback(
    (path: string) => {
      setViewedAll((prev) => {
        const current = new Set(prev[viewKey] ?? [])
        current.has(path) ? current.delete(path) : current.add(path)
        const next = { ...prev, [viewKey]: [...current] }
        api.setViewed(viewKey, next[viewKey]).catch(() => {})
        return next
      })
    },
    [viewKey],
  )

  const toggleFoldAll = useCallback(() => setFoldAll((p) => ({ folded: !p?.folded, nonce: Date.now() })), [])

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

  // ⌘B hides the side bar for a wide diff in a narrow window. useKeys ignores
  // modified keys by design, so this one registers itself.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.altKey || e.shiftKey || e.key.toLowerCase() !== 'b') return
      e.preventDefault()
      setSideOpen((v) => !v)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [setSideOpen])

  // Comment where the reviewer actually is, without hunting for a hover target.
  const commentHere = useCallback(() => {
    const at = cursor.current
    if (!at) return setToast('press n to move to a change first')
    scrollTo(at.path)
    setCommentAt({ at, nonce: Date.now() })
  }, [scrollTo])

  // The palette and the key map are the same actions reached two ways, so the
  // list is built from the handlers the keys already call.
  const commands = useMemo<Command[]>(
    () => [
      { id: 'split', label: `Diff layout: ${diffStyle === 'split' ? 'unified' : 'split'}`, hint: 's', run: () => setDiffStyle((x) => (x === 'split' ? 'unified' : 'split')) },
      { id: 'theme', label: 'Colour theme: next', hint: 't', run: () => setTheme((t) => (t === 'light' ? 'dark' : t === 'dark' ? 'system' : 'light')) },
      { id: 'fold', label: 'Collapse or expand every file', hint: 'a', run: toggleFoldAll },
      { id: 'round', label: 'Mark a review round', hint: 'm', run: markReviewed },
      { id: 'submit', label: 'Submit review (publish drafts)', hint: 'S', run: submitReview },
      { id: 'export', label: 'Copy every comment as markdown', hint: 'e', run: exportMd },
      { id: 'side', label: 'Show or hide the side bar', hint: '⌘B', run: () => setSideOpen((v) => !v) },
      { id: 'explorer', label: 'Show the Explorer', run: () => (setSideView('files'), setSideOpen(true)) },
      { id: 'rounds', label: 'Show rounds and commits', run: () => (setSideView('review'), setSideOpen(true)) },
      { id: 'allcomments', label: 'Show every comment', run: () => (setSideView('comments'), setSideOpen(true)) },
      { id: 'settings', label: 'Settings', hint: ',', run: () => setSettings(true) },
      { id: 'help', label: 'Keyboard shortcuts', hint: '?', run: () => setHelp(true) },
    ],
    [diffStyle, setDiffStyle, setTheme, toggleFoldAll, markReviewed, submitReview, exportMd, setSideView, setSideOpen],
  )

  useKeys(
    useMemo(
      () => ({
        j: () => step(1),
        k: () => step(-1),
        n: () => hunk(1),
        p: () => hunk(-1),
        ']': () => jumpComment(1),
        '[': () => jumpComment(-1),
        c: commentHere,
        v: () => active && toggleViewed(active),
        s: () => setDiffStyle((s) => (s === 'split' ? 'unified' : 'split')),
        t: () => setTheme((t) => (t === 'light' ? 'dark' : t === 'dark' ? 'system' : 'light')),
        a: toggleFoldAll,
        e: exportMd,
        m: markReviewed,
        S: submitReview,
        // The filter lives in the Explorer panel, so the key has to bring that
        // panel back before there is an input to focus.
        '/': () => {
          setSideView('files')
          setSideOpen(true)
          requestAnimationFrame(() => document.querySelector<HTMLInputElement>('.file-filter')?.focus())
        },
        ',': () => setSettings((v) => !v),
        '?': () => setHelp((h) => !h),
        Escape: () => (help ? setHelp(false) : sym.close()),
        Backspace: sym.back,
      }),
      [step, hunk, jumpComment, commentHere, active, toggleViewed, exportMd, markReviewed, submitReview, toggleFoldAll, help, sym.close, sym.back, setDiffStyle, setTheme],
    ),
  )

  // A comment is the reviewer's work. A write that fails has to say so — the
  // box closes either way, and a silently dropped paragraph is unrecoverable.
  const failed = (what: string) => (e: unknown) => {
    setToast(`Could not ${what}: ${String(e).replace(/^Error:\s*\d*\s*/, '')}`)
    loadComments()
  }

  const upsert = (c: Comment) => {
    setOrphan((o) => (o && o.id === c.id ? c : o))
    return upsertList(c)
  }

  const upsertList = (c: Comment) =>
    setComments((prev) => (prev.some((x) => x.id === c.id) ? prev.map((x) => (x.id === c.id ? c : x)) : [...prev, c]))

  if (error) return <div className="center error">{error}</div>
  if (!meta) return <DiffSkeleton />

  const emptyMessage = (): { title: string; hint?: string } => {
    if (q && allFiles.length)
      return { title: `No file matches “${filter}”`, hint: `${allFiles.length} files in this review. Press Esc to clear the filter.` }
    const round = /^since:?(\d+)?/.exec(commit)
    if (round) {
      const n = round[1] ? Number(round[1]) : meta.patchsets.at(-1)?.n
      const ps = meta.patchsets.find((p) => p.n === n)
      return ps
        ? { title: `Nothing has changed since round ${ps.n}`, hint: `Marked ${ago(ps.at)}. Pick another round or “all” on the left.` }
        : { title: 'Nothing has changed since that round' }
    }
    return meta.base
      ? { title: `No changes between ${meta.base} and the working tree`, hint: 'Pick a different base, or a commit on the left.' }
      : { title: 'No uncommitted changes', hint: 'Set a base to review a branch, or pick a commit on the left.' }
  }

  return (
    <div className="shell">
    <div className="app">
      <Sidebar
        meta={meta}
        onSettings={() => setSettings(true)}
        view={sideView}
        onView={setSideView}
        sideOpen={sideOpen}
        onSideOpen={setSideOpen}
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
        allComments={comments}
        draftsTotal={draftsTotal}
        draftsHere={visible.filter((c) => c.status === 'draft').length}
        onFile={scrollTo}
        onComment={goToComment}
        diffStyle={diffStyle}
        onDiffStyle={setDiffStyle}
        theme={theme}
        onTheme={setTheme}
        allFolded={foldAll?.folded ?? false}
        onFoldAll={toggleFoldAll}
        onExport={exportMd}
        onMarkReviewed={markReviewed}
        onSubmitReview={submitReview}
        onBase={changeBase}
        filter={filter}
        onFilter={setFilter}
      />
      <main className="main">
        {loadingDiff ? (
          <DiffSkeleton />
        ) : files.length === 0 ? (
          <Empty {...emptyMessage()} />
        ) : (
          <Virtualizer className="scroll" contentClassName="content">
            {shownFiles.map((f) => (
              <FileBoundary key={`${commit}:${f.name}:${f.isPartial ? 'part' : 'full'}:${codeTheme.light}/${codeTheme.dark}`} name={f.name}>
              <FileCard
                // Remount when a file is upgraded from hunk-only to whole-file:
                // the renderer does not re-process a fileDiff changed in place.
                // The syntax theme is in the key for the same reason: token
                // colours are written into each span as it is tokenised.
                key={`${commit}:${f.name}:${f.isPartial ? 'part' : 'full'}:${codeTheme.light}/${codeTheme.dark}`}
                file={f}
                languages={meta.languages}
                diagnostics={diagnosticsPref ?? meta.diagnostics}
                // The reference panel eats half the width; split view there is unreadable.
                diffStyle={sym.current ? 'unified' : diffStyle}
                themeType={theme}
                codeTheme={codeTheme}
                foldAll={foldAll}
                viewed={viewed.has(f.name)}
                collapsed={collapsed.has(f.name)}
                changedLines={changedLines(f)}
                onExpand={() => toggleExpanded(f.name)}
                onToggleViewed={() => toggleViewed(f.name)}
                comments={visible.filter((c) => c.filePath === f.name)}
                commentAt={commentAt?.at.path === f.name ? commentAt : null}
                reveal={revealFile?.path === f.name ? revealFile : null}
                // Only the file holding it hears about it: handing every card a
                // new prop on each jump repaints the whole review.
                currentComment={revealFile?.path === f.name ? lastComment : null}
                onGoComment={(id) => jumpComment(1, id)}
                onAdd={(c) => api.addComment({ ...c, commit }).then(upsert).catch(failed('save that comment'))}
                onUpdate={(id, fields) => api.updateComment(id, fields).then(upsert).catch(failed('update that comment'))}
                onReply={(id, body) => api.reply(id, body).then(upsert).catch(failed('post that reply'))}
                onDelete={(id) => api.deleteComment(id).then(() => setComments((p) => p.filter((c) => c.id !== id))).catch(failed('delete that comment'))}
                onCursor={(c) => (cursor.current = c)}
                onTokenClick={sym.tokenClick}
                onTokenEnter={sym.tokenEnter}
                onTokenLeave={sym.tokenLeave}
                onTokenMenu={sym.openMenu}
              />
              </FileBoundary>
            ))}
          </Virtualizer>
        )}
      </main>
      {sym.current && (
        <RefPanel
          key={`${codeTheme.light}/${codeTheme.dark}`}
          target={sym.current}
          depth={sym.depth}
          themeType={theme}
          codeTheme={codeTheme}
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
      {sym.notice && <div className="notice" role="status" aria-live="polite">{sym.notice}</div>}
      {toast && <Toast text={toast} onDone={() => setToast(null)} />}
      <Overlay open={!!orphan} onClose={() => setOrphan(null)} label="Comment outside this diff" className="orphan">
        {orphan && (
          <div className="orphan-panel">
            <div className="orphan-head">
              <span className="mono">{orphan.filePath}</span>
              <span className="dim">
                line {orphan.startLine ? `${orphan.startLine}–${orphan.lineNumber}` : orphan.lineNumber}
              </span>
              <button className="mini" onClick={() => setOrphan(null)} aria-label="Close">
                Done
              </button>
            </div>
            <p className="set-note">
              This line is not in the diff you are looking at — rewritten since, or outside the current base. The thread
              is kept, with the code it was written against.
            </p>
            {orphan.lineContent && <pre className="orphan-code mono">{orphan.lineContent}</pre>}
            <Thread
              comment={orphan}
              onUpdate={(id, fields) => api.updateComment(id, fields).then(upsert).catch(failed('update that comment'))}
              onReply={(id, body) => api.reply(id, body).then(upsert).catch(failed('post that reply'))}
              onDelete={(id) =>
                api
                  .deleteComment(id)
                  .then(() => {
                    setComments((prev) => prev.filter((c) => c.id !== id))
                    setOrphan(null)
                  })
                  .catch(failed('delete that comment'))
              }
            />
          </div>
        )}
      </Overlay>
      <Settings
        open={settings}
        onClose={() => setSettings(false)}
        meta={meta}
        theme={theme}
        onTheme={setTheme}
        diffStyle={diffStyle}
        onDiffStyle={setDiffStyle}
        diagnostics={diagnosticsPref}
        onDiagnostics={setDiagnosticsPref}
        collapseOver={collapsePref}
        onCollapseOver={setCollapsePref}
        codeTheme={codeTheme}
        onCodeTheme={setCodeTheme}
        onBase={changeBase}
        onShowKeys={() => {
          setSettings(false)
          setHelp(true)
        }}
      />
      <Overlay open={help} onClose={() => setHelp(false)} label="Keyboard shortcuts" className="help">
        <table>
          <tbody>
            <tr><td><kbd>j</kbd> / <kbd>k</kbd></td><td>next / previous file</td></tr>
            <tr><td><kbd>n</kbd> / <kbd>p</kbd></td><td>next / previous change block</td></tr>
            <tr><td><kbd>]</kbd> / <kbd>[</kbd></td><td>next / previous comment</td></tr>
            <tr><td><kbd>c</kbd></td><td>comment on the current change</td></tr>
            <tr><td><kbd>v</kbd></td><td>toggle viewed on current file</td></tr>
            <tr><td><kbd>/</kbd></td><td>filter files</td></tr>
            <tr><td><kbd>m</kbd></td><td>mark a review round (enables “since round N”)</td></tr>
            <tr><td><kbd>S</kbd></td><td>submit review (publish all drafts)</td></tr>
            <tr><td><kbd>s</kbd></td><td>split / unified</td></tr>
            <tr><td><kbd>t</kbd></td><td>light / dark / follow the system</td></tr>
            <tr><td><kbd>a</kbd></td><td>collapse / expand every file</td></tr>
            <tr><td><kbd>e</kbd></td><td>copy all comments as markdown</td></tr>
            <tr><td><kbd>,</kbd></td><td>settings</td></tr>
            <tr><td><kbd>⌘↵</kbd></td><td>submit comment</td></tr>
            <tr><td><kbd>⌘</kbd>+click</td><td>go to definition, or references when already on it</td></tr>
            <tr><td><kbd>⌥</kbd>+click</td><td>find references</td></tr>
            <tr><td>right-click</td><td>definition, references, copy location</td></tr>
            <tr><td>hover</td><td>type info</td></tr>
            <tr><td><kbd>⌫</kbd> / <kbd>Esc</kbd></td><td>back / close Reference panel</td></tr>
            <tr><td><kbd>⌘B</kbd></td><td>show / hide the side bar</td></tr>
            <tr><td><kbd>⌘P</kbd></td><td>go to file</td></tr>
            <tr><td><kbd>⌘⇧P</kbd> / <kbd>F1</kbd></td><td>command palette</td></tr>
            <tr><td><kbd>?</kbd></td><td>this help</td></tr>
          </tbody>
        </table>
      </Overlay>
    </div>
    <Palette files={allFiles.map((f) => f.name)} commands={commands} onFile={scrollTo} />
    <StatusBar
      meta={meta}
      files={files}
      viewed={viewed}
      comments={visible}
      draftsTotal={draftsTotal}
      offline={offline}
      onView={setSideView}
      onSubmitReview={submitReview}
      onHelp={() => setHelp(true)}
    />
    </div>
  )
}
