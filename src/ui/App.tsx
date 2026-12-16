import { useCallback, useEffect, useMemo, useRef, useState, type ComponentProps } from 'react'
import { parsePatchFiles, type FileDiffMetadata } from '@pierre/diffs'
import { Virtualizer } from '@pierre/diffs/react'
import type { Comment } from '../types'
import { api } from './api'
import { Sidebar, type View } from './components/Sidebar'
import { StatusBar } from './components/StatusBar'
import { ReviewBar } from './components/ReviewBar'
import { Palette, type Command } from './components/Palette'
import { FindBar } from './components/FindBar'
import { FileCard } from './components/FileCard'
import { RefPanel } from './components/RefPanel'
import { Ruler, lineOffset } from './components/Ruler'
import { SymbolMenu } from './components/SymbolMenu'
import { useKeys } from './useKeys'
import { useSymbols } from './useSymbols'
import { jumpHunk, resetHunkCursor, revealComment, type Cursor } from './hunkNav'
import { useFullDiffs } from './useFullDiffs'
import { fileKey, hunkAt, hunkSpans, viewedHunks, type HunkSpan } from './viewed'
import { lineOf } from './diffDom'
import { useReview } from './useReview'
import { useBlame } from './useBlame'
import { useFollowScroll } from './useFollowScroll'
import { useViewedProgress } from './useViewedProgress'
import { onSaveFailed } from './saveFailed'
import { useStored } from './useStored'
import { currentMatch, installSelectionMatches } from './selectionMatches'
import { ago } from './ago'
import { Settings } from './components/Settings'
import { ScopePanel } from './components/ScopePanel'
import { EMPTY_SCOPE, isNarrowed, scoper, type Scope } from './scope'
import { DiffSkeleton, Empty, FileBoundary, Toast } from './components/Chrome'
import { Help } from './components/Help'
import { Orphan } from './components/Orphan'
import { agentPrompt } from './agentPrompt'
import { DEFAULT_CODE_THEME, type CodeTheme, type ThemeChoice } from './components/theme'

export type DiffStyle = 'split' | 'unified'

const NO_COMMENTS: Comment[] = []

/** The per-file handlers a card is given, one set per path for the life of the page. */
type CardActions = Pick<ComponentProps<typeof FileCard>, 'onExpand' | 'onToggleViewed' | 'onToggleHunk' | 'onGoComment' | 'onAdd' | 'onUpdate' | 'onReply' | 'onDelete'>
const NO_HUNKS: readonly string[] = []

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
  const [commit, setCommit] = useState('all')
  useEffect(installSelectionMatches, [])
  const [active, setActive] = useState<string | null>(null)
  const [foldOne, setFoldOne] = useState<{ path: string; nonce: number } | null>(null)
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
  // the palette's way into the review bar's finish panel
  const [openFinish, setOpenFinish] = useState(0)
  const [toast, setToast] = useState<string | null>(null)
  // progress and preferences save themselves; when one does not, the screen must not go on looking saved
  useEffect(() => onSaveFailed((what) => setToast(`Could not save ${what}. Is lods still running, and up to date?`)), [])
  const cursor = useRef<Cursor | null>(null)
  // the same cursor as state, for what shows it: the status bar's blame
  const [focus, setFocus] = useState<Cursor | null>(null)
  const moveCursor = useCallback((c: Cursor | null) => {
    cursor.current = c
    setFocus(c)
  }, [])
  const blame = useBlame(focus, commit)
  const [commentAt, setCommentAt] = useState<{ at: Cursor; nonce: number } | null>(null)
  const sym = useSymbols()

  const { meta, patch, loadingDiff, comments, setComments, error, setError, offline, loadMeta, loadComments } = useReview(commit, setToast)
  useEffect(() => {
    api.scope().then(setScopeState).catch(() => {})
  }, [])

  // 'system' removes the attribute rather than setting it, so the stylesheet's
  // prefers-color-scheme query is what answers, and it keeps answering as the
  // OS flips at dusk without this tab reloading.
  useEffect(() => {
    if (theme === 'system') document.documentElement.removeAttribute('data-theme')
    else document.documentElement.setAttribute('data-theme', theme)
  }, [theme])
  useEffect(() => resetHunkCursor(document.querySelector<HTMLElement>('.main .scroll')), [filter, patch])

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
  // and the same array again for a file whose comments did not change when
  // another file's did, or that one comment re-renders every file that has any
  const lastByFile = useRef(new Map<string, Comment[]>())
  const commentsByFile = useMemo(() => {
    const by = new Map<string, Comment[]>()
    for (const c of visible) {
      const list = by.get(c.filePath)
      list ? list.push(c) : by.set(c.filePath, [c])
    }
    for (const [path, list] of by) {
      const was = lastByFile.current.get(path)
      if (was && was.length === list.length && was.every((c, i) => c === list[i])) by.set(path, was)
    }
    lastByFile.current = by
    return by
  }, [visible])
  // Drafts anywhere, not only in this view: a draft you cannot see is a draft you lose.
  const draftsTotal = useMemo(() => comments.filter((c) => c.status === 'draft').length, [comments])

  const scrollTo = useCallback((path: string) => {
    setActive(path)
    document.getElementById(`file-${path}`)?.scrollIntoView({ block: 'start' })
  }, [])

  useFollowScroll(active, setActive, loadingDiff, files.length)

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

  const { viewed, changedSinceViewed, toggleViewed, markShownViewed, hunks: hunksViewed, toggleHunk } = useViewedProgress(meta, commit, allFiles, files, setToast)

  // Files read part of the way, for the places that count progress by the file:
  // a long file three hunks in is not the same as one not opened.
  const hunkProgress = useMemo(() => {
    const m = new Map<string, { done: number; total: number }>()
    for (const f of files) {
      const stored = hunksViewed[f.name]
      if (!stored?.length || viewed.has(f.name) || f.hunks.length < 2) continue
      const spans = hunkSpans(f)
      const done = viewedHunks(stored, spans, false).size
      if (done) m.set(f.name, { done, total: spans.length })
    }
    return m
  }, [files, hunksViewed, viewed])

  // Tick the hunk the cursor is in and move on to the next change, so a long
  // file is read as: n to land, h when done with it, and so on down. With no
  // cursor in a hunk it takes the first unread one on screen: having read down
  // to it with the wheel is as good a way of getting there as n.
  const tickHunk = useCallback(() => {
    const scroller = document.querySelector<HTMLElement>('.main .scroll')
    const spansOf = (path: string) => {
      const file = allFiles.find((f) => f.name === path)
      return file && file.hunks.length > 1 ? hunkSpans(file) : []
    }
    const tickedIn = (path: string, spans: HunkSpan[]) => viewedHunks(hunksViewed[path] ?? NO_HUNKS, spans, viewed.has(path))
    const at = cursor.current
    let target = at ? { path: at.path, span: hunkAt(spansOf(at.path), at.side, at.line) } : null
    if (!target?.span && scroller) {
      const box = scroller.getBoundingClientRect()
      for (const card of document.querySelectorAll<HTMLElement>('.file:not(.is-collapsed):not(.is-folded)')) {
        const r = card.getBoundingClientRect()
        if (r.bottom < box.top || r.top > box.bottom) continue
        const path = card.id.replace(/^file-/, '')
        const spans = spansOf(path)
        const ticked = tickedIn(path, spans)
        for (const row of card.querySelector('diffs-container')?.shadowRoot?.querySelectorAll<HTMLElement>('[data-line-type^="change"]') ?? []) {
          const rr = row.getBoundingClientRect()
          if (rr.bottom < box.top || rr.top > box.bottom) continue
          const side = row.dataset.lineType?.includes('deletion') ? 'deletions' as const : 'additions' as const
          const span = hunkAt(spans, side, lineOf(row))
          if (!span || ticked.has(span.key)) continue
          target = { path, span }
          moveCursor({ path, side, line: lineOf(row) })
          break
        }
        if (target?.span) break
      }
    }
    if (!target?.span) {
      const one = at && allFiles.find((f) => f.name === at.path)?.hunks.length === 1
      return setToast(one ? 'this file is one hunk: press v to mark it viewed' : 'no unread hunk on screen: press n to move to a change')
    }
    const { path, span } = target
    const was = tickedIn(path, spansOf(path)).has(span.key)
    const fileDone = toggleHunk(path, span.key)
    if (was) return
    // carry on from the end of this hunk; a file just finished folds, so from its top
    const card = document.getElementById(`file-${path}`)
    if (!scroller || !card) return
    const top = card.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop
    const end = fileDone ? undefined : lineOffset(card, span.lastChange.line, span.lastChange.side)
    scroller.dataset.hunkAt = String(top + (end ?? 0))
    // after the fold has been laid out, or the jump would measure the open card
    requestAnimationFrame(() => requestAnimationFrame(() => hunk(1)))
  }, [allFiles, hunksViewed, viewed, toggleHunk, hunk, moveCursor])

  const toggleFoldAll = useCallback(() => setFoldAll((p) => ({ folded: !p?.folded, nonce: Date.now() })), [])

  // the next file in reading order that is not viewed yet, wrapping round: the
  // review bar's progress and the finish panel both offer it
  const nextUnviewed = useCallback(() => {
    if (!files.length) return
    const i = files.findIndex((f) => f.name === active)
    const order = [...files.slice(i + 1), ...files.slice(0, i + 1)]
    const next = order.find((f) => !viewed.has(f.name))
    if (!next) return setToast('every file in this view is viewed')
    openFile(next.name)
  }, [files, active, viewed, openFile])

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

  // no pick copies every unresolved comment; a pick from the comments panel copies exactly that
  const copyForAgent = useCallback((picked?: Comment[]) => {
    const list = picked ?? comments.filter((c) => c.status !== 'resolved')
    const text = agentPrompt(list, meta?.branch)
    if (!text) return setToast('no unresolved comments to copy')
    const n = list.length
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
      { id: 'finish', label: 'Finish review: progress, drafts, rounds, hand-off', run: () => setOpenFinish(Date.now()) },
      { id: 'submit', label: 'Submit review (publish drafts)', hint: 'S', run: submitReview },
      { id: 'side', label: 'Show or hide the side bar', hint: '⌘B', run: () => setSideOpen((v) => !v) },
      { id: 'explorer', label: 'Show the Explorer', run: () => (setSideView('files'), setSideOpen(true)) },
      { id: 'rounds', label: 'Show rounds and commits', run: () => (setSideView('review'), setSideOpen(true)) },
      { id: 'allcomments', label: 'Show every comment', run: () => (setSideView('comments'), setSideOpen(true)) },
      { id: 'copy-agent', label: 'Copy unresolved comments as an AI agent prompt', run: () => copyForAgent() },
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
        h: tickHunk,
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
      [step, hunk, jumpComment, commentHere, active, toggleViewed, tickHunk, setFoldOne, markReviewed, submitReview, toggleFoldAll, help, sym.close, sym.back, setDiffStyle, setTheme],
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

  // What each card calls, read when it is called. Cards are memoised, and a
  // fresh closure per card per render made every card in the review render
  // again on each cursor move, each scroll past a file and each poll.
  const latest = useRef({ toggleExpanded, toggleViewed, toggleHunk, jumpComment, commit, upsert, failed })
  latest.current = { toggleExpanded, toggleViewed, toggleHunk, jumpComment, commit, upsert, failed }
  const cardActions = useRef(new Map<string, CardActions>())
  const actionsFor = (path: string): CardActions => {
    let a = cardActions.current.get(path)
    if (a) return a
    const l = () => latest.current
    a = {
      onExpand: () => l().toggleExpanded(path),
      onToggleViewed: () => l().toggleViewed(path),
      onToggleHunk: (key) => l().toggleHunk(path, key),
      onGoComment: (id) => l().jumpComment(1, id),
      onAdd: (c) => api.addComment({ ...c, commit: l().commit }).then(l().upsert).catch(l().failed('save that comment')),
      onUpdate: (id, fields) => api.updateComment(id, fields).then(l().upsert).catch(l().failed('update that comment')),
      onReply: (id, body) => api.reply(id, body).then(l().upsert).catch(l().failed('post that reply')),
      onDelete: (id) => api.deleteComment(id).then(() => setComments((p) => p.filter((c) => c.id !== id))).catch(l().failed('delete that comment')),
    }
    cardActions.current.set(path, a)
    return a
  }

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
    <ReviewBar
      meta={meta}
      commit={commit}
      onCommit={(c) => {
        setCommit(c)
        setActive(null)
        moveCursor(null)
        resetHunkCursor(document.querySelector<HTMLElement>('.main .scroll'))
      }}
      onBase={changeBase}
      files={files}
      viewed={viewed}
      hunkProgress={hunkProgress}
      comments={visible}
      allComments={comments}
      draftsTotal={draftsTotal}
      diffStyle={diffStyle}
      onDiffStyle={setDiffStyle}
      onShowComments={() => (setSideView('comments'), setSideOpen(true))}
      onSubmitReview={submitReview}
      onMarkRound={markReviewed}
      onCopyForAgent={() => copyForAgent()}
      onNextUnviewed={nextUnviewed}
      openFinish={openFinish}
    />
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
        hunkProgress={hunkProgress}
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
                {...actionsFor(f.name)}
                hunksViewed={hunksViewed[f.name] ?? NO_HUNKS}
                comments={commentsByFile.get(f.name) ?? NO_COMMENTS}
                commentAt={commentAt?.at.path === f.name ? commentAt : null}
                reveal={revealFile?.path === f.name ? revealFile : null}
                // Only the file holding it hears about it: handing every card a
                // new prop on each jump repaints the whole review.
                currentComment={revealFile?.path === f.name ? lastComment : null}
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
      <Orphan
        comment={orphan}
        onClose={() => setOrphan(null)}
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
      <Help open={help} onClose={() => setHelp(false)} />
    </div>
    <Palette files={scopedFiles.map((f) => f.name)} commands={commands} onFile={openFile} />
    <StatusBar
      meta={meta}
      viewed={viewed}
      offline={offline}
      blame={focus && blame ? { line: focus.line, ...blame } : null}
      active={active}
      onToggleViewed={toggleViewed}
      onView={(v) => (setSideView(v), setSideOpen(true))}
      onHelp={() => setHelp(true)}
    />
    </div>
  )
}
