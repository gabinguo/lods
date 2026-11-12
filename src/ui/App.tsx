import { Component, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { parsePatchFiles, type FileDiffMetadata } from '@pierre/diffs'
import { Virtualizer } from '@pierre/diffs/react'
import type { Blame, Comment, Meta } from '../types'
import { api } from './api'
import { Sidebar, type View } from './components/Sidebar'
import { StatusBar } from './components/StatusBar'
import { Palette, type Command } from './components/Palette'
import { FindBar } from './components/FindBar'
import { FileCard } from './components/FileCard'
import { RefPanel } from './components/RefPanel'
import { Ruler } from './components/Ruler'
import { SymbolMenu } from './components/SymbolMenu'
import { useKeys } from './useKeys'
import { useSymbols } from './useSymbols'
import { jumpHunk, resetHunkCursor, revealComment, type Cursor } from './hunkNav'
import { useFullDiffs } from './useFullDiffs'
import { fileKey, nextViewed, splitViewed, upgradeViewed } from './viewed'
import { useStored } from './useStored'
import { currentMatch, installSelectionMatches } from './selectionMatches'
import { ago } from './ago'
import { Settings } from './components/Settings'
import { ScopePanel } from './components/ScopePanel'
import { EMPTY_SCOPE, isNarrowed, scoper, type Scope } from './scope'
import { Thread } from './components/Thread'
import { Overlay } from './components/Overlay'
import { Logo } from './components/Logo'
import { agentPrompt } from './agentPrompt'
import { DEFAULT_CODE_THEME, type CodeTheme, type ThemeChoice } from './components/theme'

export type DiffStyle = 'split' | 'unified'

const NO_COMMENTS: Comment[] = []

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
  c.lineNumber === 0 ||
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
  useEffect(installSelectionMatches, [])
  const [active, setActive] = useState<string | null>(null)
  const [foldOne, setFoldOne] = useState<{ path: string; nonce: number } | null>(null)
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
  // Per repository, in this browser: which part of the review you are reading
  // is your own choice, not the project's.
  // kept on the server: each run gets a new port, so browser storage starts empty every time
  const [scope, setScopeState] = useState<Scope>(EMPTY_SCOPE)
  const [scopeOpen, setScopeOpen] = useState(false)
  const [help, setHelp] = useState(false)
  const [toast, setToast] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  // The server is a process in someone's terminal; Ctrl-C there must not leave
  // a tab that looks live. Polls stay silent about a blip, the strip says so.
  const [offline, setOffline] = useState(false)
  const cursor = useRef<Cursor | null>(null)
  // the same cursor as state, for what shows it: the status bar's blame
  const [focus, setFocus] = useState<Cursor | null>(null)
  const moveCursor = useCallback((c: Cursor | null) => {
    cursor.current = c
    setFocus(c)
  }, [])
  // blame of the focused line; a beat of delay so walking with n/p does not fire a git run per stop
  const [blame, setBlame] = useState<Blame | null>(null)
  useEffect(() => {
    setBlame(null)
    if (!focus) return
    let live = true
    const t = setTimeout(() => api.blame(focus.path, focus.line, focus.side, commit).then((b) => live && setBlame(b)).catch(() => {}), 120)
    return () => {
      live = false
      clearTimeout(t)
    }
  }, [focus, commit])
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
    api.scope().then(setScopeState).catch(() => {})
  }, [loadMeta, loadComments])

  // `quiet` marks a poll rather than a first look: no skeleton over a review
  // already on screen, and a dropped request is the offline strip's business
  // rather than a toast every few seconds.
  const loadDiff = useCallback(
    (quiet = false) => {
      if (!quiet) setLoadingDiff(true)
      return api
        .diff(commit)
        .then((r) => setPatch(r.patch))
        .catch((e) => {
          if (!quiet) setToast(String(e).replace(/^Error:\s*\d*\s*/, ''))
        })
        .finally(() => {
          if (!quiet) setLoadingDiff(false)
        })
    },
    [commit],
  )

  useEffect(() => {
    loadDiff()
  }, [loadDiff])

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
      // The worktree moves while you read it — the author pushing a fix, or you
      // fixing a typo yourself, is the ordinary case here rather than the
      // exception. An unchanged patch is the same string and React drops the
      // render; a changed one repaints the files it touched and takes the tick
      // off the ones already read.
      loadDiff(true)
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
  }, [loadComments, loadMeta, loadDiff])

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

  const setScope = useCallback((s: Scope) => {
    setScopeState(s)
    api.setScope(s).catch(failed('save the review scope'))
  }, [])
  const scopedFiles = useMemo(() => {
    if (!isNarrowed(scope)) return allFiles
    const keep = scoper(scope)
    return allFiles.filter((f) => keep(f.name))
  }, [allFiles, scope])

  // The filter scopes the review itself, not just the sidebar listing.
  const q = filter.trim().toLowerCase()
  const files = useMemo(() => (q ? scopedFiles.filter((f) => f.name.toLowerCase().includes(q)) : scopedFiles), [scopedFiles, q])

  // Rebuild whole-file diffs where possible: a hunk-only diff has no context to
  // expand into, so the "N unmodified lines" separators do nothing.
  const hydrated = useFullDiffs(patch, allFiles, commit)
  const shownFiles = useMemo(
    () => (hydrated.size === 0 ? files : files.map((f) => hydrated.get(fileKey(f)) ?? f)),
    [files, hydrated],
  )

  // The version of each file as the patch parsed it. `shownFiles` may hold
  // hydrated copies, whose object ids are not the ones to key on.
  const versions = useMemo(() => new Map(allFiles.map((f) => [f.name, fileKey(f)])), [allFiles])

  const collapsed = useMemo(() => {
    const limit = collapsePref ?? meta?.collapseOver ?? 500
    const set = new Set<string>()
    if (limit > 0) for (const f of allFiles) if (changedLines(f) > limit && !expanded.has(f.name)) set.add(f.name)
    return set
  }, [allFiles, expanded, collapsePref, meta?.collapseOver])

  const visible = useMemo(() => comments.filter((c) => c.commit === commit), [comments, commit])
  // one stable array per file: a fresh one on every render (a hover card showing
  // is enough) makes the renderer rebuild every row, and drops the text selection with them
  const commentsByFile = useMemo(() => {
    const by = new Map<string, Comment[]>()
    for (const c of visible) by.set(c.filePath, [...(by.get(c.filePath) ?? []), c])
    return by
  }, [visible])
  // Drafts anywhere, not only in this view: a draft you cannot see is a draft you lose.
  const draftsTotal = useMemo(() => comments.filter((c) => c.status === 'draft').length, [comments])

  const scrollTo = useCallback((path: string) => {
    setActive(path)
    document.getElementById(`file-${path}`)?.scrollIntoView({ block: 'start' })
  }, [])

  // follow the reading position: the current file is the one under the top edge,
  // but a file just jumped to stays current while it fills the top half, so a
  // hunk or comment centred near a file's start does not hand `v` the file above
  const activeRef = useRef(active)
  activeRef.current = active
  useEffect(() => {
    const scroller = document.querySelector<HTMLElement>('.main .scroll')
    if (!scroller) return
    let frame = 0
    const track = () => {
      frame = 0
      const box = scroller.getBoundingClientRect()
      const cards = scroller.querySelectorAll<HTMLElement>('.file[id^="file-"]')
      let top: string | null = null
      for (const card of cards) {
        const r = card.getBoundingClientRect()
        const path = card.id.slice(5)
        if (path === activeRef.current && r.bottom > box.top && r.top < box.top + box.height / 2) return
        if (top === null && r.top <= box.top + 1 && r.bottom > box.top) top = path
      }
      if (top !== null && top !== activeRef.current) setActive(top)
    }
    const onScroll = () => { if (!frame) frame = requestAnimationFrame(track) }
    scroller.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      scroller.removeEventListener('scroll', onScroll)
      cancelAnimationFrame(frame)
    }
  }, [loadingDiff, files.length])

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
      moveCursor(c)
      setActive(c.path)
    })
  }, [moveCursor])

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
  const [revealFile, setRevealFile] = useState<{ path: string; id: string; nonce: number; whole?: boolean } | null>(null)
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
          return revealComment(named, () => setOrphan(named))
        }
      } else {
        i = i < 0 ? (d === 1 ? 0 : order.length - 1) : (i + d + order.length) % order.length
      }
      const c = order[i]
      setLastComment(c.id)
      setActive(c.filePath)
      setExpanded((prev) => (prev.has(c.filePath) ? prev : new Set(prev).add(c.filePath)))
      setRevealFile({ path: c.filePath, id: c.id, nonce: Date.now() })
      revealComment(c, () => setOrphan(c))
    },
    [commentOrder, comments, lastComment],
  )

  // Cmd+F searches the file being read: the one a selection is in, else the one at the top
  // of the view. The browser's own find cannot, since rows off screen are never painted.
  const [find, setFind] = useState<{ path: string; seed: { text: string; nonce: number } } | null>(null)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.altKey || e.key.toLowerCase() !== 'f') return
      const scroller = document.querySelector<HTMLElement>('.main .scroll')
      const top = (scroller?.getBoundingClientRect().top ?? 0) + 60
      const inView = [...document.querySelectorAll<HTMLElement>('.main .file')].find((c) => c.getBoundingClientRect().bottom > top)
      const path = currentMatch?.path ?? inView?.id.replace(/^file-/, '')
      if (!path) return // nothing to search: let the browser's find have it
      e.preventDefault()
      setFind({ path, seed: { text: currentMatch?.text ?? '', nonce: Date.now() } })
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  // quick open names one file: open it whether folded, viewed or collapsed for size,
  // or it lands on a one-line summary that is hard to spot in the list
  const openFile = useCallback(
    (path: string, whole = false) => {
      setExpanded((prev) => (prev.has(path) ? prev : new Set(prev).add(path)))
      setRevealFile({ path, id: '', nonce: Date.now(), whole })
      scrollTo(path)
    },
    [scrollTo],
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
        moveCursor(null)
        return setPendingJump(id)
      }
      jumpComment(1, id)
    },
    [comments, commit, jumpComment, moveCursor],
  )

  // Progress is remembered per view and kept on the server, so closing the
  // browser or the server does not lose a long review. The key carries the
  // branch and base too: the same file in another branch's review is a
  // different file, and must not show up as already viewed.
  const viewKey = `${meta?.branch ?? ''}@${meta?.base ?? 'HEAD'}/${commit}`

  // Viewed progress records the file *version* that was read, so a file edited
  // after you ticked it off comes back unticked — and says so. See viewed.ts.
  const { viewed, changed: changedSinceViewed } = useMemo(
    () => splitViewed(viewedAll[viewKey] ?? [], allFiles),
    [viewedAll, viewKey, allFiles],
  )

  const writeViewed = useCallback(
    (entries: string[]) => {
      setViewedAll((prev) => ({ ...prev, [viewKey]: entries }))
      api.setViewed(viewKey, entries).catch(() => {})
    },
    [viewKey],
  )

  const toggleViewed = useCallback(
    (path: string) => writeViewed(nextViewed(viewedAll[viewKey] ?? [], allFiles, path, !viewed.has(path))),
    [viewKey, viewedAll, allFiles, viewed, writeViewed],
  )

  // Progress written before versions were recorded, pinned once to the files
  // now on screen, so a review already in progress starts noticing edits
  // instead of staying ticked for good.
  useEffect(() => {
    const stored = viewedAll[viewKey]
    if (!stored?.length || !allFiles.length) return
    const upgraded = upgradeViewed(stored, allFiles)
    if (upgraded.every((e, i) => e === stored[i])) return
    writeViewed(upgraded)
  }, [viewedAll, viewKey, allFiles, writeViewed])

  // Finishing a review is the one moment worth saying out loud. The ref carries
  // the view it was last true for, so switching into a review that is already
  // finished — or reloading one — stays silent; only the file you just marked
  // that emptied the list gets the word.
  const finished = useRef('')
  useEffect(() => {
    const done = files.length > 0 && files.every((f) => viewed.has(f.name))
    if (done && finished.current === `${viewKey}:false`) setToast(`all ${files.length} files viewed`)
    finished.current = `${viewKey}:${done}`
  }, [files, viewed, viewKey])

  // Everything on screen at once, for the part of a review you trust on sight
  // (generated clients, renamed fixtures) once the scope has narrowed to it.
  const markShownViewed = useCallback(() => {
    let entries = viewedAll[viewKey] ?? []
    for (const f of files) if (!viewed.has(f.name)) entries = nextViewed(entries, allFiles, f.name, true)
    writeViewed(entries)
  }, [viewedAll, viewKey, files, viewed, allFiles, writeViewed])

  const toggleFoldAll = useCallback(() => setFoldAll((p) => ({ folded: !p?.folded, nonce: Date.now() })), [])

  const toggleExpanded = useCallback((path: string) => {
    setExpanded((prev) => {
      const next = new Set(prev)
      next.has(path) ? next.delete(path) : next.add(path)
      return next
    })
  }, [])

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

  const copyForAgent = useCallback(() => {
    const text = agentPrompt(comments, meta?.branch ?? '')
    if (!text) return setToast('no unresolved comments to copy')
    const n = comments.filter((c) => c.status !== 'resolved').length
    navigator.clipboard.writeText(text).then(
      () => setToast(`copied ${n} comment${n > 1 ? 's' : ''} for an AI agent`),
      () => setToast('could not write to the clipboard'),
    )
  }, [comments, meta?.branch])

  // The palette and the key map are the same actions reached two ways, so the
  // list is built from the handlers the keys already call.
  const commands = useMemo<Command[]>(
    () => [
      { id: 'split', label: `Diff layout: ${diffStyle === 'split' ? 'unified' : 'split'}`, hint: 's', run: () => setDiffStyle((x) => (x === 'split' ? 'unified' : 'split')) },
      { id: 'theme', label: 'Colour theme: next', hint: 't', run: () => setTheme((t) => (t === 'light' ? 'dark' : t === 'dark' ? 'system' : 'light')) },
      { id: 'fold', label: 'Collapse or expand every file', hint: 'a', run: toggleFoldAll },
      { id: 'round', label: 'Mark a review round', hint: 'm', run: markReviewed },
      { id: 'scope', label: 'Review scope: choose folders', hint: 'o', run: () => setScopeOpen(true) },
      { id: 'scope-clear', label: 'Review scope: everything', run: () => setScope(EMPTY_SCOPE) },
      { id: 'viewed-all', label: 'Mark every file shown as viewed', run: markShownViewed },
      { id: 'submit', label: 'Submit review (publish drafts)', hint: 'S', run: submitReview },
      { id: 'side', label: 'Show or hide the side bar', hint: '⌘B', run: () => setSideOpen((v) => !v) },
      { id: 'explorer', label: 'Show the Explorer', run: () => (setSideView('files'), setSideOpen(true)) },
      { id: 'rounds', label: 'Show rounds and commits', run: () => (setSideView('review'), setSideOpen(true)) },
      { id: 'allcomments', label: 'Show every comment', run: () => (setSideView('comments'), setSideOpen(true)) },
      { id: 'copy-agent', label: 'Copy unresolved comments as an AI agent prompt', run: copyForAgent },
      { id: 'settings', label: 'Settings', hint: ',', run: () => setSettings(true) },
      { id: 'help', label: 'Keyboard shortcuts', hint: '?', run: () => setHelp(true) },
    ],
    [diffStyle, setDiffStyle, setTheme, toggleFoldAll, markReviewed, submitReview, setSideView, setSideOpen, setScope, markShownViewed, copyForAgent],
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
        x: () => {
          if (!active) return
          setFoldOne({ path: active, nonce: Date.now() })
          // keep the header where the eye is: folding from mid-file would leave the card far above
          requestAnimationFrame(() => document.getElementById(`file-${active}`)?.scrollIntoView({ block: 'start' }))
        },
        s: () => setDiffStyle((s) => (s === 'split' ? 'unified' : 'split')),
        t: () => setTheme((t) => (t === 'light' ? 'dark' : t === 'dark' ? 'system' : 'light')),
        a: toggleFoldAll,
        m: markReviewed,
        o: () => setScopeOpen(true),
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
      [step, hunk, jumpComment, commentHere, active, toggleViewed, setFoldOne, markReviewed, submitReview, toggleFoldAll, help, sym.close, sym.back, setDiffStyle, setTheme],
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
    if (q && scopedFiles.length)
      return { title: `No file matches “${filter}”`, hint: `${scopedFiles.length} files in scope. Press Esc to clear the filter.` }
    if (allFiles.length && !scopedFiles.length)
      return { title: 'Nothing in the review scope', hint: `All ${allFiles.length} files are outside it. Press o to choose folders.` }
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
          moveCursor(null)
          resetHunkCursor(document.querySelector<HTMLElement>('.main .scroll'))
        }}
        files={files}
        totalFiles={scopedFiles.length}
        scope={isNarrowed(scope) ? { shown: scopedFiles.length, of: allFiles.length } : null}
        onScope={() => setScopeOpen(true)}
        active={active}
        viewed={viewed}
        changedSinceViewed={changedSinceViewed}
        comments={visible}
        allComments={comments}
        onCopyForAgent={copyForAgent}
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
            {shownFiles.map((f) => {
              // Remount when a file is upgraded from hunk-only to whole-file,
              // and when the file itself changes on disk: the renderer does not
              // re-process a fileDiff changed in place. The syntax theme is in
              // the key for the same reason — token colours are written into
              // each span as it is tokenised.
              const cardKey = `${commit}:${versions.get(f.name) ?? f.name}:${f.isPartial ? 'part' : 'full'}:${codeTheme.light}/${codeTheme.dark}`
              return (
              <FileBoundary key={cardKey} name={f.name}>
              <FileCard
                key={cardKey}
                file={f}
                languages={meta.languages}
                diagnostics={diagnosticsPref ?? meta.diagnostics}
                // The reference panel eats half the width; split view there is unreadable.
                diffStyle={sym.current ? 'unified' : diffStyle}
                themeType={theme}
                codeTheme={codeTheme}
                foldAll={foldAll}
                toggleFold={foldOne?.path === f.name ? foldOne : null}
                viewed={viewed.has(f.name)}
                changedSinceViewed={changedSinceViewed.has(f.name)}
                collapsed={collapsed.has(f.name)}
                changedLines={changedLines(f)}
                onExpand={() => toggleExpanded(f.name)}
                onToggleViewed={() => toggleViewed(f.name)}
                comments={commentsByFile.get(f.name) ?? NO_COMMENTS}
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
                onCursor={moveCursor}
                onTokenClick={sym.tokenClick}
                onTokenEnter={sym.tokenEnter}
                onTokenLeave={sym.tokenLeave}
                onTokenMenu={sym.openMenu}
              />
              </FileBoundary>
              )
            })}
            <Ruler files={shownFiles} comments={comments} />
          </Virtualizer>
        )}
        {find && !loadingDiff && shownFiles.some((f) => f.name === find.path) && (
          <FindBar
            key={find.path}
            file={shownFiles.find((f) => f.name === find.path)!}
            seed={find.seed}
            onOpen={openFile}
            onClose={() => setFind(null)}
          />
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
                {orphan.lineNumber === 0 ? 'whole file' : `line ${orphan.startLine ? `${orphan.startLine}–${orphan.lineNumber}` : orphan.lineNumber}`}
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
      <ScopePanel open={scopeOpen} onClose={() => setScopeOpen(false)} paths={allFiles.map((f) => f.name)} scope={scope} onScope={setScope} />
      <Overlay open={help} onClose={() => setHelp(false)} label="Keyboard shortcuts" className="help">
        <table>
          <tbody>
            <tr><td><kbd>j</kbd> / <kbd>k</kbd></td><td>next / previous file</td></tr>
            <tr><td><kbd>n</kbd> / <kbd>p</kbd></td><td>next / previous change block</td></tr>
            <tr><td><kbd>]</kbd> / <kbd>[</kbd></td><td>next / previous comment</td></tr>
            <tr><td><kbd>c</kbd></td><td>comment on the current change</td></tr>
            <tr><td><kbd>v</kbd></td><td>toggle viewed on current file</td></tr>
            <tr><td><kbd>x</kbd></td><td>collapse / expand current file</td></tr>
            <tr><td><kbd>/</kbd></td><td>filter files</td></tr>
            <tr><td><kbd>o</kbd></td><td>review scope: which folders are in the review</td></tr>
            <tr><td><kbd>m</kbd></td><td>mark a review round (enables “since round N”)</td></tr>
            <tr><td><kbd>S</kbd></td><td>submit review (publish all drafts)</td></tr>
            <tr><td><kbd>s</kbd></td><td>split / unified</td></tr>
            <tr><td><kbd>t</kbd></td><td>light / dark / follow the system</td></tr>
            <tr><td><kbd>a</kbd></td><td>collapse / expand every file</td></tr>
            <tr><td><kbd>,</kbd></td><td>settings</td></tr>
            <tr><td><kbd>⇧↵</kbd> / <kbd>⌘↵</kbd></td><td>post comment</td></tr>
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
    <Palette files={scopedFiles.map((f) => f.name)} commands={commands} onFile={openFile} />
    <StatusBar
      meta={meta}
      files={files}
      viewed={viewed}
      comments={visible}
      draftsTotal={draftsTotal}
      offline={offline}
      blame={focus && blame ? { line: focus.line, ...blame } : null}
      active={active}
      onToggleViewed={toggleViewed}
      onView={setSideView}
      onSubmitReview={submitReview}
      onHelp={() => setHelp(true)}
    />
    </div>
  )
}
