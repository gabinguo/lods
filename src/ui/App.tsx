import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ComponentProps } from 'react'
import type { FileDiffMetadata } from '@pierre/diffs'
import { Virtualizer } from '@pierre/diffs/react'
import type { AskContext, Comment, Patchset } from '../types'
import { api, errorText } from './api'
import { patchFiles } from './patchFiles'
import { Sidebar, type View } from './components/Sidebar'
import { ActionBar } from './components/ActionBar'
import { FinishReview } from './components/FinishReview'
import { AGENT_LOGO, AgentLogo } from './components/AgentLogo'
import { IconButton } from './components/ui'
import { Icon } from './icons'
import { Palette, type Command } from './components/Palette'
import { FindBar } from './components/FindBar'
import { FileCard } from './components/FileCard'
import { RefPanel } from './components/RefPanel'
import { Ruler, lineOffset } from './components/Ruler'
import { SymbolMenu } from './components/SymbolMenu'
import { useKeys } from './useKeys'
import { focusPage, focusThread, pageScroller } from './pageFocus'
import { useKeepPlace } from './useKeepPlace'
import { useSymbols, type MenuAt } from './useSymbols'
import { followLine, isInView, landOn, linesInView, nextBlock, putBack, revealComment, topIn, type Block, type Cursor } from './hunkNav'
import { moved, readPage, writePage, type Place } from './place'
import { commentPlace, lineStops, nextLine, span, type Lines } from './pickLines'
import { boxesOf, cardOf, closeBox, draftOf, moveBoxes, openBox, placeBox, quoteOf, useUnsent, type AskPlace, type Unsent } from './boxes'
import { walkComments } from './commentWalk'
import { changeBlocks } from './rulerSpans'
import { useFullDiffs } from './useFullDiffs'
import { usePlaced } from './usePlaced'
import { inHunk } from './anchor'
import { waitsForYou } from './replies'
import { useHighlightPool } from './highlightPool'
import { fileKey, hunkAt, hunkSpans, viewedHunks, withCacheKey, type HunkSpan } from './viewed'
import { useReview } from './useReview'
import { useBlame } from './useBlame'
import { useViewedProgress } from './useViewedProgress'
import { onSaveFailed } from './saveFailed'
import { useAskAgent } from './useAskAgent'
import { useStored } from './useStored'
import { usePanels } from './panels'
import { currentMatch, installSelectionMatches, selectedCode } from './selectionMatches'
import { ago } from './ago'
import { nextCommit } from './nextCommit'
import { useSummary } from './useSummary'
import { lineNow } from './lineNow'
import { Settings } from './components/Settings'
import { ScopePanel } from './components/ScopePanel'
import { EMPTY_SCOPE, isNarrowed, scoper, type Scope } from './scope'
import { DiffSkeleton, Empty, FileBoundary, Toast } from './components/Chrome'
import { ConfirmUnview } from './components/ConfirmUnview'
import { Help } from './components/Help'
import { Orphan } from './components/Orphan'
import { AskPanel } from './components/AskPanel'
import { claimBox, holdKeys } from './drafts'
import { GoneDraft } from './components/GoneDraft'
import { changedLines, isLockfile } from './diffStat'
import { agentPrompt } from './agentPrompt'
import { DEFAULT_CODE_THEME, type CodeTheme, type ThemeChoice } from './components/theme'

export type DiffStyle = 'split' | 'unified'

const NO_COMMENTS: Comment[] = []

const roundSays = (r: Patchset & { same?: true }) =>
  r.same ? `nothing changed since round ${r.n}, so no new round` : `round ${r.n} marked`

/** The per-file handlers a card is given, one set per path for the life of the page. */
type CardActions = Pick<ComponentProps<typeof FileCard>, 'onExpand' | 'onOpenWhole' | 'onToggleHunk' | 'onWholeFile' | 'onGoComment' | 'onAdd' | 'onUpdate' | 'onReply' | 'onDelete'>
const NO_HUNKS: readonly string[] = []
const HELD = 'this file is not shown: press x to open it'

/** where the reader was: in which view, on which file, and where in it */
interface Spot { view: string; path: string | null; place: Place | null }

const baseName = (path: string) => path.slice(path.lastIndexOf('/') + 1)

export function App() {
  // what a reload comes back to
  const [saved] = useState(readPage)
  const [commit, setCommit] = useState(saved?.view ?? 'all')
  useEffect(installSelectionMatches, [])
  // the file last opened by name; `active` below is the one actually on the page
  const [picked, setActive] = useState<string | null>(saved?.path ?? null)
  // counts requests to show a file, the one already on the page included
  const [turn, setTurn] = useState(0)
  // the bar over the diff, where the file on the page writes its own name
  const [headSlot, setHeadSlot] = useState<HTMLElement | null>(null)
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set(saved?.open ? [saved.path] : []))
  // the files with every line shown, not only their changes
  const [whole, setWhole] = useState<Set<string>>(() => new Set(saved?.whole ? [saved.path] : []))
  const showWhole = useCallback((path: string, on: boolean) => setWhole((prev) => {
    if (prev.has(path) === on) return prev
    const next = new Set(prev)
    on ? next.add(path) : next.delete(path)
    return next
  }), [])
  const [diffStyle, setDiffStyle] = useStored<DiffStyle>('diffStyle', 'split')
  const [wrapLines, setWrapLines] = useStored<boolean>('wrapLines', false)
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
  const [unviewOpen, setUnviewOpen] = useState(false)
  const [findFile, setFindFile] = useState(0)
  // the empty page's way into the side bar's list of bases
  const [askBase, setAskBase] = useState(0)
  const [finishOpen, setFinishOpen] = useState(false)
  const sym = useSymbols()
  const [ask, setAsk] = useState({ open: false, nonce: 0 })
  const agent = useAskAgent(ask.open)
  const openAsk = useCallback(() => {
    setAsk({ open: true, nonce: Date.now() })
    showPanel('ask')
  }, [])
  // one that is open may still have no room: then it waits behind the one asked for last
  const { width: panelWidth, show: showPanel, grip, narrow, oneColumn } = usePanels({ side: sideOpen, ref: !!sym.current, ask: ask.open })
  const frame = (p: 'ref' | 'ask') => ({ width: panelWidth[p], hidden: !panelWidth[p], grip: grip(p) })
  useLayoutEffect(() => {
    if (sym.current) showPanel('ref')
  }, [sym.current, showPanel])
  const openSide = useCallback(() => {
    setSideOpen(true)
    showPanel('side')
  }, [setSideOpen, showPanel])
  const sideShown = panelWidth.side > 0
  const toggleSide = useCallback(() => (sideShown ? setSideOpen(false) : openSide()), [sideShown, setSideOpen, openSide])
  const closeAsk = useCallback(() => setAsk((a) => ({ ...a, open: false })), [])
  const [toast, setToast] = useState<string | null>(null)
  // progress and preferences save themselves; when one does not, the screen must not go on looking saved
  useEffect(() => onSaveFailed((what) => setToast(`Could not save ${what}. Is lods still running, and up to date?`)), [])
  const cursor = useRef<Cursor | null>(null)
  // the same cursor as state, for what shows it: the status bar's blame
  const [focus, setFocus] = useState<Cursor | null>(null)
  // ] and [ were pressed last: walking on in the same file is one jump to come back from
  const walking = useRef(false)
  const pickLine = useCallback((c: Cursor | null) => {
    if (c) walking.current = false
    cursor.current = c
    setFocus(c)
  }, [])
  // code selected before a key moved the cursor on is not what c means any more
  const passed = useRef('')
  const moveCursor = useCallback((c: Cursor | null) => {
    passed.current = JSON.stringify(selectedCode())
    pickLine(c)
  }, [pickLine])
  const blame = useBlame(focus, commit)
  // every file of the project, for the ones a review needs but does not hold.
  // Asked for when something is about to list them, so it is never far behind
  const [project, setProject] = useState<string[] | null>(null)
  const loadProject = useCallback(() => {
    api.projectFiles().then(setProject, (e) => setToast(`Could not list the project files: ${errorText(e)}`))
  }, [])
  useEffect(() => {
    if (sideView === 'project' && sideOpen) loadProject()
  }, [sideView, sideOpen, loadProject])
  // an answer can name any file of the project; once is enough for that
  useEffect(() => {
    if (ask.open && !project) loadProject()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ask.open, loadProject])
  const projectPaths = useMemo(() => project && new Set(project), [project])

  const { meta, patch, large, diffError, loadDiff, loadingDiff, comments, setComments, error, setError, offline, loadMeta, loadComments } = useReview(commit, setToast)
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

  const allFiles = useMemo<FileDiffMetadata[]>(() => {
    try {
      return patchFiles(patch).map(withCacheKey)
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
    for (const f of allFiles) {
      if (expanded.has(f.name)) continue
      // a lockfile is checked, not read: it starts closed, whatever its size
      if (isLockfile(f.name) || (limit > 0 && changedLines(f) > limit)) set.add(f.name)
    }
    return set
  }, [allFiles, expanded, collapsePref, meta?.collapseOver])

  // where each comment's code is now, which is what every list, jump and mark goes by
  const { all: placed, here: visible, byPath: fileOf } = usePlaced(comments, commit, allFiles, hydrated)
  const placedNow = useRef(placed)
  placedNow.current = placed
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
  const unsent = useUnsent(comments)
  const draftsTotal = useMemo(() => comments.filter((c) => c.status === 'draft').length, [comments])

  // z takes the last tick back, and returns to where it was made
  const ticks = useRef<(Spot & { undo: () => void })[]>([])
  const ticked = useRef((_undo: () => void) => {})
  const { loaded, unsaved, viewed, commitsRead, changedSinceViewed, toggleViewed, markShownViewed, unviewShown, hunks: hunksViewed, toggleHunk } = useViewedProgress(meta, commit, allFiles, files, scopedFiles, isNarrowed(scope) ? JSON.stringify(scope) : '', useCallback((undo: () => void) => ticked.current(undo), []))

  // Files read part of the way, for the places that count progress by the file:
  // a long file three hunks in is not the same as one not opened.
  const hunkProgress = useMemo(() => {
    const m = new Map<string, { done: number; total: number }>()
    for (const f of scopedFiles) {
      const stored = hunksViewed[f.name]
      if (!stored?.length || viewed.has(f.name) || f.hunks.length < 2) continue
      const spans = hunkSpans(f)
      const done = viewedHunks(stored, spans, false).size
      if (done) m.set(f.name, { done, total: spans.length })
    }
    return m
  }, [scopedFiles, hunksViewed, viewed])

  // The review is a queue: what is left to read in reading order, then what is
  // viewed. The side bar lists it, j and k walk it, and one file of it is on the page.
  const queue = useMemo(() => [...files.filter((f) => !viewed.has(f.name)), ...files.filter((f) => viewed.has(f.name))], [files, viewed])
  // The file on the page can leave the change under the reader: deleted, reverted
  // or renamed on disk. The review goes on from where it stood in the list
  const before = useRef<FileDiffMetadata[] | null>(null)
  const gone = loadingDiff || allFiles.some((f) => f.name === picked) ? undefined : before.current?.find((f) => f.name === picked)
  useLayoutEffect(() => {
    if (!gone) before.current = loadingDiff ? null : allFiles
  })
  const after = useMemo(() => {
    if (!gone || !before.current) return null
    const was = before.current
    const old = new Set(was.map((f) => f.name))
    const now = allFiles.find((f) => f.prevName === gone.name || (!old.has(f.name) && !!f.newObjectId && f.newObjectId === gone.newObjectId))?.name
    // done before its card is drawn, which reads them once
    if (now) moveBoxes(cardOf(commit, gone.name), cardOf(commit, now))
    const i = was.findIndex((f) => f.name === gone.name)
    const left = new Set(files.filter((f) => !viewed.has(f.name)).map((f) => f.name))
    return {
      renamed: !!now,
      path: now ?? [...was.slice(i + 1), ...was.slice(0, i)].find((f) => left.has(f.name))?.name,
      drafts: now ? [] : unsent.filter((u) => u.path === gone.name && (u.comment || u.view === commit)).map((u) => u.key),
    }
    // as things stood when it went: the drafts are being written to from then on
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gone?.name])
  const stranded = after?.drafts.length ? after.drafts : null
  const active = stranded ? null : ((files.some((f) => f.name === picked) ? picked : after?.path ?? queue[0]?.name) ?? null)
  // Settle on the file shown: left to follow the queue, ticking its last hunk
  // would swap the page from under the reader. Not while a filter is typed, so
  // clearing it comes back to the file you were on.
  useEffect(() => {
    if (loaded && !loadingDiff && !gone && active && active !== picked && !q) setActive(active)
  }, [loaded, loadingDiff, gone, active, picked, q])
  const page = shownFiles.find((f) => f.name === active)
  // beside a panel two columns of code are unreadable, so there is only one to have
  const style: DiffStyle = oneColumn ? 'unified' : diffStyle
  const blocks = useMemo(() => (page ? changeBlocks(page, style === 'split') : []), [page, style])
  const spans = useMemo(() => (page ? hunkSpans(page) : []), [page])
  const pageName = loadingDiff || !loaded ? undefined : page?.name
  const version = pageName && versions.get(pageName)
  const build = page ? [version, page.isPartial, style, wrapLines && panelWidth.page, whole.has(page.name), codeTheme.light, codeTheme.dark].join() : ''
  const places = useKeepPlace(commit, pageName ? page : undefined, build, cursor, moveCursor)
  ticked.current = (undo) => void ticks.current.push({ view: commit, path: active, place: places.here(), undo })
  const leavePage = useRef(() => {})
  leavePage.current = () => {
    if (pageName) writePage({ view: commit, path: pageName, open: expanded.has(pageName), whole: whole.has(pageName), place: places.here() })
  }
  useEffect(() => {
    const onHide = () => leavePage.current()
    window.addEventListener('pagehide', onHide)
    return () => window.removeEventListener('pagehide', onHide)
  }, [])
  useEffect(() => {
    if (pageName) focusPage(pageName)
  }, [pageName, commit, turn])
  // the tab says which file is open and how much is left, after the threads an
  // agent has answered: those are what is worth coming back from another tab for
  const left = scopedFiles.filter((f) => !viewed.has(f.name)).length
  const waiting = useMemo(() => comments.filter(waitsForYou).length, [comments])
  useEffect(() => {
    const where = pageName ? `${baseName(pageName)} · ${left} left · lods` : 'lods'
    document.title = waiting ? `(${waiting}) ${where}` : where
  }, [pageName, left, waiting])

  // turn the page. The cursor stays behind with the file it was in
  const show = useCallback((path: string) => {
    // a file the filter hides is still a file you can ask for by name
    if (!files.some((f) => f.name === path)) setFilter('')
    if (cursor.current?.path !== path) moveCursor(null)
    setActive(path)
    setTurn((n) => n + 1)
  }, [files, moveCursor])

  const land = useCallback((path: string, b: Block, whole = false) => {
    moveCursor({ path, side: b.side, line: b.line })
    landOn(path, b, whole)
  }, [moveCursor])

  // land on a file's first change (or its last, coming from below). A file read
  // part of the way, or changed since it was viewed, starts at what is new in it
  const landFirst = useCallback((path: string, d: 1 | -1 = 1) => {
    const file = shownFiles.find((f) => f.name === path)
    if (!file) return
    const all = changeBlocks(file, style === 'split')
    const own = hunkSpans(file)
    const read = viewedHunks(hunksViewed[path] ?? NO_HUNKS, own, false)
    const unread = d === 1 && !viewed.has(path) && all.find((b) => !read.has(hunkAt(own, b.side, b.line)?.key ?? ''))
    const first = unread || all.at(d === 1 ? 0 : -1)
    if (first) land(path, first)
  }, [shownFiles, hunksViewed, viewed, land, style])

  // open a file with the cursor on a change, so n, c and h carry on from where the reading does
  const openAt = useCallback((path: string, d: 1 | -1 = 1) => {
    show(path)
    if (!collapsed.has(path)) landFirst(path, d)
  }, [show, collapsed, landFirst])

  // go back to a file: to the place it was left at, or its first change when there is none
  const resume = useCallback((path: string, at?: Place | null) => {
    const f = allFiles.find((f) => f.name === path)
    if (!at || !f || collapsed.has(path)) return openAt(path)
    show(path)
    const file = hydrated.get(fileKey(f)) ?? f
    moveCursor(at.cursor && { path, ...moved(at.file, file, at.cursor) })
    putBack(path, at, file)
  }, [allFiles, collapsed, openAt, show, hydrated, moveCursor])
  // looking at another file and coming back is not starting over; reading a viewed one again is
  const goFile = useCallback((path: string) => {
    const at = places.get(commit, path)
    // nor is reading one that changed since: that starts at what is new in it
    const stale = changedSinceViewed.has(path) && !!at?.file && fileKey(at.file) !== versions.get(path)
    resume(path, viewed.has(path) || stale ? null : at)
  }, [resume, viewed, changedSinceViewed, versions, commit])

  useEffect(() => {
    if (!gone || !after || stranded) return
    setToast(after.renamed ? `${baseName(gone.name)} is now ${after.path}` : `${baseName(gone.name)} is no longer in the change`)
    if (after.renamed) resume(after.path!, places.get(commit, gone.name))
    // an empty page is done with the file that left: the next one to turn up is settled on
    else active ? openAt(active) : setActive(null)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gone?.name])

  // the file the review moves on to from here: the next one down the list that
  // is not viewed, wrapping round to any passed over. A filter is a way to find
  // a file, not a smaller review: once its files are read, the rest come next
  const nextUp = useMemo(() => {
    const i = files.findIndex((f) => f.name === active)
    return [...files.slice(i + 1), ...files.slice(0, Math.max(0, i)), ...scopedFiles].find((f) => f.name !== active && !viewed.has(f.name))?.name ?? null
  }, [files, scopedFiles, active, viewed])
  useHighlightPool(codeTheme, nextUp && !collapsed.has(nextUp) ? shownFiles.find((f) => f.name === nextUp) : undefined)
  // the file each view was left on, and whether one just asked for is still to be landed in
  const leftOn = useRef(new Map<string, string | null>())
  const arriving = useRef(!!saved)
  // the place a reload comes back to is for that one landing
  const reloaded = useRef(saved)
  const pickCommit = useCallback((c: string, path: string | null = leftOn.current.get(c) ?? active) => {
    if (c === commit) return
    leftOn.current.set(commit, active)
    arriving.current = true
    setCommit(c)
    setActive(path)
    moveCursor(null)
  }, [commit, active, moveCursor])

  // reading commit by commit, the last file of one leads to the next commit not read
  const oneCommit = !!meta?.commits.some((c) => c.sha === commit)
  const commitUp = useMemo(() => (meta && !nextUp ? nextCommit(meta.commits, commit, commitsRead) : null), [meta, nextUp, commit, commitsRead])
  useEffect(() => {
    if (!arriving.current || loadingDiff || !loaded) return
    arriving.current = false
    const was = reloaded.current
    reloaded.current = null
    if (active) resume(active, places.get(commit, active) ?? (was?.view === commit && was.path === active ? was.place : null))
  }, [loadingDiff, loaded, active, commit, resume])

  // the way back from a jump, and from a tick
  const trail = useRef<Spot[]>([])
  const pushHere = useCallback(() => {
    if (active) trail.current = [...trail.current.slice(-49), { view: commit, path: active, place: places.here() }]
  }, [commit, active])
  const goToSpot = useCallback(({ view, path, place }: Spot) => {
    if (view !== commit) {
      if (view !== 'all' && !view.startsWith('since') && !meta?.commits.some((c) => c.sha === view)) return false
      if (path) places.set(view, path, place)
      pickCommit(view, path)
      return true
    }
    if (!path || !allFiles.some((f) => f.name === path)) return false
    resume(path, place)
    return true
  }, [commit, meta, allFiles, pickCommit, resume])
  const goBack = useCallback(() => {
    for (let s = trail.current.pop(); s; s = trail.current.pop()) if (goToSpot(s)) return
    setToast('no jump to go back from')
  }, [goToSpot])
  const undoTick = useCallback(() => {
    const t = ticks.current.pop()
    if (!t) return setToast('nothing ticked to take back')
    t.undo()
    // the panel a last tick opened, and a toast that counts what it ticked, are about a review no longer done
    setFinishOpen(false)
    setToast(null)
    goToSpot(t)
  }, [goToSpot])
  // a reload can name a commit that has been rewritten since; another branch is another review
  const review = meta && `${meta.branch}@${meta.base}`
  useEffect(() => {
    ticks.current = []
    trail.current = []
    if (meta && saved && commit === saved.view && /^[0-9a-f]{7,}$/.test(commit) && !meta.commits.some((c) => c.sha === commit)) pickCommit('all')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [review])
  const forward = useCallback(() => {
    // the files here are still the last view's: a quick second press must not act on them
    if (loadingDiff) return
    if (nextUp) return openAt(nextUp)
    if (commitUp) {
      setFilter('')
      return pickCommit(commitUp.sha, null)
    }
    if (files.length || oneCommit) setFinishOpen(true)
  }, [loadingDiff, nextUp, openAt, commitUp, pickCommit, files.length, oneCommit])

  // n and p run through the whole review: past a file's last change they turn to
  // the next file not viewed, one held back for its size included: it is still to read
  const hunk = useCallback((d: 1 | -1) => {
    if (!active) return
    const b = collapsed.has(active) ? null : nextBlock(active, blocks, d)
    if (b) return land(active, b)
    const i = files.findIndex((f) => f.name === active)
    const on = d === 1 ? files.slice(i + 1) : files.slice(0, i).reverse()
    const next = on.find((f) => !viewed.has(f.name))
    if (!next) return setToast(d === 1 ? 'no change further on in the files left to read' : 'no change further back in the files left to read')
    openAt(next.name, d)
  }, [active, blocks, collapsed, files, viewed, land, openAt])

  const step = useCallback((d: 1 | -1) => {
    const i = queue.findIndex((f) => f.name === active)
    const next = queue[i + d]
    if (next) goFile(next.name)
  }, [queue, active, goFile])

  // reading a file and ticking it is one motion: the tick turns the page
  const viewAndGo = useCallback(() => {
    if (loadingDiff) return
    if (active) {
      if (!viewed.has(active)) toggleViewed(active)
    } else if (oneCommit && !scopedFiles.length && !diffError) {
      // a commit with nothing to show is read by moving past it
      markShownViewed()
    } else return
    forward()
    if (unsent.some((u) => u.path === active)) setToast(`This leaves an unsent comment in ${baseName(active!)}`)
  }, [loadingDiff, active, viewed, toggleViewed, oneCommit, scopedFiles.length, diffError, markShownViewed, forward, unsent])

  // Comments in reading order — file order first, then line — so ] and [ walk
  // the review the way the eye does rather than the order they were written in.
  // One on a line the diff leaves out is walked to like any other: the jump
  // shows the whole file, or opens the thread on its own.
  const commentOrder = useMemo(
    () => shownFiles.flatMap((f) => [...(commentsByFile.get(f.name) ?? NO_COMMENTS)].sort((a, b) => a.lineNumber - b.lineNumber)),
    [commentsByFile, shownFiles],
  )

  // Where the walk is, by id rather than by index: comments arrive and get
  // resolved while you read, and an index into a list that changed under you
  // jumps somewhere arbitrary.
  const [lastComment, setLastComment] = useState<string | null>(null)
  // A file collapsed for its size still holds comments, so jumping to one
  // opens it first.
  const [revealFile, setRevealFile] = useState<{ path: string; nonce: number } | null>(null)
  const jumpComment = useCallback(
    (d: 1 | -1, id?: string, arrived = false) => {
      // Only the walk needs somewhere to walk. Naming one directly must still
      // work when this view renders none of them — that is exactly the case
      // where the thread has nowhere to sit and has to open on its own.
      if (!id && !commentOrder.length) return setToast('no comments in this view')
      // Walking is for work still to do, so resolved threads are stepped over —
      // unless that is all there is, when skipping everything would look like a
      // broken key. Naming one directly always finds it, resolved or not.
      const unresolved = commentOrder.filter((c) => c.status !== 'resolved')
      const order = id ? commentOrder : unresolved.length ? unresolved : commentOrder
      // Named directly — a header chevron, the picker, the sidebar badge — it is
      // gone to even if the walk skips it: the reviewer is pointing at it.
      const c = id
        ? placedNow.current.find((x) => x.id === id)
        : walkComments(commentOrder, order, d, lastComment, { files: shownFiles.map((f) => f.name), path: active, line: cursor.current?.line ?? 0 })
      if (!c) return setToast('that comment is no longer here')
      setLastComment(c.id)
      const file = fileOf.get(c.filePath)
      if (!file) return setOrphanId(c.id)
      if (!arrived && (!walking.current || c.filePath !== active)) pushHere()
      // a line between two hunks has a row only while the whole file is shown
      if (!inHunk(file, c)) showWhole(c.filePath, true)
      show(c.filePath)
      if (c.lineNumber) moveCursor({ path: c.filePath, side: c.side, line: c.lineNumber })
      setExpanded((prev) => (prev.has(c.filePath) ? prev : new Set(prev).add(c.filePath)))
      setRevealFile({ path: c.filePath, nonce: Date.now() })
      walking.current = true
      revealComment(c.id, () => placedNow.current.find((x) => x.id === c.id), () => setOrphanId(c.id))
    },
    [commentOrder, lastComment, fileOf, show, shownFiles, active, moveCursor, pushHere, showWhole],
  )

  // Cmd+F searches the file on the page. The browser's own find cannot, since rows off screen are never painted.
  const onPage = useRef(active)
  onPage.current = active
  const [find, setFind] = useState<{ path: string; seed: { text: string; nonce: number }; panel?: boolean } | null>(null)
  // the file find itself showed every line of: closing find shows its changes again
  const unfolded = useRef<string | null>(null)
  // the Reference panel's file instead, when that is what is being read: it was
  // opened by name, or pressed last, and no page has been turned since
  const refPath = panelWidth.ref ? sym.current?.locations[sym.current.index].path ?? null : null
  const reading = useRef<string | null>(null)
  useEffect(() => {
    reading.current = sym.current?.mode === 'file' || reading.current ? refPath : null
    if (!refPath) setFind((f) => (f?.panel ? null : f))
  }, [sym.current, refPath])
  useEffect(() => {
    reading.current = null
    // a find bar left behind would take the keys on coming back to its file
    setFind((f) => (f?.panel ? f : null))
  }, [active, commit])
  useEffect(() => {
    const onDown = (e: PointerEvent) => {
      reading.current = (e.target as Element).closest?.('.ref-panel') ? refPath : null
    }
    window.addEventListener('pointerdown', onDown, true)
    return () => window.removeEventListener('pointerdown', onDown, true)
  }, [refPath])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.altKey || e.key.toLowerCase() !== 'f') return
      const panel = reading.current !== null
      const path = reading.current ?? onPage.current
      if (!path) return // nothing to search: let the browser's find have it
      e.preventDefault()
      if (!panel) unfolded.current = null
      setFind({ path, panel, seed: { text: panel ? '' : currentMatch?.text ?? '', nonce: Date.now() } })
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  // quick open names one file: open it even if it is collapsed for its size
  const openFile = useCallback(
    (path: string, whole = false) => {
      setExpanded((prev) => (prev.has(path) ? prev : new Set(prev).add(path)))
      setRevealFile({ path, nonce: Date.now() })
      if (whole) showWhole(path, true)
      show(path)
    },
    [show, showWhole],
  )

  /** open a file with the cursor on these lines, unfolding it when they are not part of a change */
  const openLines = useCallback((path: string, file: FileDiffMetadata, at: Lines) => {
    const folded = !file.isPartial && !inHunk(file, at)
    openFile(path, folded)
    if (at.lineNumber) land(path, { side: at.side, line: at.startLine ?? at.lineNumber }, folded)
  }, [openFile, land])

  const wholeOf = useCallback((path: string) => {
    const f = allFiles.find((x) => x.name === path)
    return f && (hydrated.get(fileKey(f)) ?? f)
  }, [allFiles, hydrated])

  // a place asked for before the file's unchanged lines have arrived
  const [awaited, setAwaited] = useState<{ path: string; line: number } | null>(null)

  // a place named in one of the agent's answers. Lines there are the new side's.
  const goTo = useCallback(
    (path: string, line?: number) => {
      const file = wholeOf(path)
      const printed = !line || (!!file && inHunk(file, { lineNumber: line, side: 'additions' }))
      // what is cited is often the code around a change, folded away until every line shows
      const folded = !printed && !!file && !file.isPartial && line <= file.additionLines.length
      openFile(path, folded)
      const coming = !printed && !!file?.isPartial && file.type.includes('change') && !hydrated.size
      setAwaited(coming ? { path, line } : null)
      if (coming) return
      if (!printed && !folded) setToast(`no line ${line} of ${baseName(path)} in this diff`)
      if (!line || (!printed && !folded)) return moveCursor(null)
      land(path, { side: 'additions', line }, folded)
    },
    [wholeOf, hydrated, openFile, moveCursor, land],
  )
  const openRef = useCallback((path: string, line?: number) => {
    sym.openFile(path, line)
    // the file may be the one already open, behind Ask
    showPanel('ref')
  }, [sym.openFile, showPanel])
  const visit = useCallback((path: string, line?: number) => {
    pushHere()
    goTo(path, line)
  }, [pushHere, goTo])
  // any file by name: one in the review is its diff, any other is read beside it
  const inScope = useMemo(() => new Set(scopedFiles.map((f) => f.name)), [scopedFiles])
  const openAny = useCallback(
    (path: string, line?: number) => {
      if (!inScope.has(path)) return openRef(path, line)
      if (line) return visit(path, line)
      pushHere()
      goFile(path)
    },
    [inScope, goFile, visit, pushHere, openRef],
  )
  useEffect(() => {
    if (!awaited || !hydrated.size) return
    if (active === awaited.path) goTo(awaited.path, awaited.line)
    else setAwaited(null)
  }, [awaited, hydrated, active, goTo])

  // from the Reference panel, which reads the working tree: a commit or a round may number the line differently
  const allPaths = useMemo(() => new Set(allFiles.map((f) => f.name)), [allFiles])
  const openInDiff = useCallback((path: string, line: number, was: string[]) => {
    const file = wholeOf(path)
    const at = line && file && (!file.isPartial || file.type === 'new') ? lineNow(file.additionLines, line, was) : line
    visit(path, at || undefined)
  }, [wholeOf, visit])

  // A comment written in another view (another commit, another round) has no
  // row here. Switch to the view that owns it, then jump once the diff for it
  // has landed — revealComment only retries for a few frames, far less than a
  // fetch takes.
  // A comment whose line this diff no longer contains. The thread is still the
  // reviewer's work — it opens here, with the code it was written against, so
  // rewritten lines never swallow the thinking that went into them.
  const [orphanId, setOrphanId] = useState<string | null>(null)
  const orphan = useMemo(() => placed.find((c) => c.id === orphanId) ?? null, [placed, orphanId])
  const [pendingJump, setPendingJump] = useState<string | null>(null)
  useEffect(() => {
    if (!pendingJump || loadingDiff) return
    const id = pendingJump
    setPendingJump(null)
    jumpComment(1, id, true)
  }, [pendingJump, loadingDiff, jumpComment])

  const goToComment = useCallback(
    (id: string) => {
      const c = comments.find((x) => x.id === id)
      if (c && c.commit !== commit && !visible.some((x) => x.id === id)) {
        pushHere()
        pickCommit(c.commit)
        // the comment is where to land there
        arriving.current = false
        return setPendingJump(id)
      }
      jumpComment(1, id)
    },
    [comments, visible, commit, jumpComment, pickCommit, pushHere],
  )

  // go back to writing: to the thread it is in, or to the box, in the view it was opened in
  const [pendingUnsent, setPendingUnsent] = useState<Unsent | null>(null)
  const goToUnsent = useCallback((u: Unsent, arrived = false) => {
    if (u.comment) return goToComment(u.comment)
    if (!arrived) pushHere()
    if (u.view !== commit) {
      pickCommit(u.view, u.path)
      // the box is where to land there
      arriving.current = false
      return setPendingUnsent(u)
    }
    const file = wholeOf(u.path)
    const box = boxesOf(cardOf(u.view, u.path)).find((b) => draftOf(cardOf(u.view, u.path), b.id) === u.key)
    if (!file || !box) return setToast(`That file is not in this view any more: ${u.path}`)
    openLines(u.path, file, placeBox(box, file))
    holdKeys(u.key)
    claimBox(u.key)
  }, [commit, goToComment, pickCommit, wholeOf, openLines, pushHere])
  useEffect(() => {
    if (!pendingUnsent || loadingDiff) return
    setPendingUnsent(null)
    goToUnsent(pendingUnsent, true)
  }, [pendingUnsent, loadingDiff, goToUnsent])

  // Tick the hunk the cursor is in and move on to the next change, so a long
  // file is read as: n to land, h when done with it, and so on down. With no
  // cursor in a hunk it takes the first unread one on screen: having read down
  // to it with the wheel is as good a way of getting there as n. It never takes
  // a tick away: on a hunk already read it only moves on.
  const tickHunk = useCallback(() => {
    const spansOf = (path: string) => {
      const file = allFiles.find((f) => f.name === path)
      return file ? hunkSpans(file) : []
    }
    const tickedIn = (path: string, spans: HunkSpan[]) => viewedHunks(hunksViewed[path] ?? NO_HUNKS, spans, viewed.has(path))
    const at = cursor.current
    let target = at ? { path: at.path, span: hunkAt(spansOf(at.path), at.side, at.line) } : null
    if (!target?.span && active) {
      const spans = spansOf(active)
      const ticked = tickedIn(active, spans)
      for (const { side, line, changed } of linesInView(active)) {
        const span = changed && hunkAt(spans, side, line)
        if (!span || ticked.has(span.key)) continue
        target = { path: active, span }
        moveCursor({ path: active, side, line })
        break
      }
    }
    if (!target?.span) return setToast(active && collapsed.has(active) ? HELD : 'no unread hunk on screen: press n to move to a change')
    const { path, span } = target
    const own = spansOf(path)
    const read = tickedIn(path, own)
    const fileDone = read.has(span.key) ? viewed.has(path) : toggleHunk(path, span.key)
    if (fileDone) return forward()
    // on to the next hunk not read yet, wrapping round to any passed over
    const i = own.findIndex((s) => s.key === span.key)
    const next = [...own.slice(i + 1), ...own.slice(0, i)].find((s) => !read.has(s.key))
    const at0 = next && blocks.find((b) => hunkAt(own, b.side, b.line)?.key === next.key)
    if (at0) land(path, at0)
  }, [active, collapsed, allFiles, hunksViewed, viewed, toggleHunk, forward, blocks, land, moveCursor])

  const nextUnviewed = useCallback(() => {
    setFinishOpen(false)
    if (!nextUp && active && !viewed.has(active)) return setToast('this is the last file not viewed: press v when you have read it')
    forward()
  }, [nextUp, active, viewed, forward])

  const toggleExpanded = useCallback((path: string) => {
    setExpanded((prev) => {
      const next = new Set(prev)
      next.has(path) ? next.delete(path) : next.add(path)
      return next
    })
    setTurn((n) => n + 1)
    if (collapsed.has(path)) landFirst(path)
  }, [collapsed, landFirst])

  const diffMenu = useCallback((at: MenuAt) => sym.openMenu({ ...at, inDiff: true }), [sym.openMenu])
  const { summary, setSummary, summaryCopied, roundMarked } = useSummary(meta && `lods:summary:${meta.repoName}:${meta.branch}`)
  const markReviewed = useCallback(
    (copied = '') =>
      api.markRound().then((r) => {
        roundMarked()
        loadMeta()
        setToast(copied ? `${copied}, ${roundSays(r)}` : roundSays(r))
      }, failed(copied ? `mark a review round, though the comments are copied` : 'mark a review round')),
    [loadMeta, roundMarked],
  )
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
          // already there, nothing else asks for the new diff before the next poll
          if (commit !== 'all') pickCommit('all')
          else {
            arriving.current = true
            loadDiff()
          }
          return loadMeta()
        })
        .catch((e) => setToast(`Could not change the base: ${errorText(e)}`)),
    [commit, loadDiff, loadMeta, pickCommit],
  )
  const chooseBase = useCallback(() => {
    openSide()
    setAskBase(Date.now())
  }, [openSide])

  // rounds belong to a branch: after a checkout this view may name one that does not exist here
  useEffect(() => {
    const rounds = /^since(?::(\d+))?(?:\.\.(\d+))?$/.exec(commit)?.slice(1).filter(Boolean)
    if (!meta || !rounds || rounds.every((n) => meta.patchsets.some((p) => p.n === Number(n)))) return
    pickCommit('all')
    setToast(`No review round ${rounds.join(' to ')} on ${meta.branch}: showing all changes`)
  }, [commit, meta, pickCommit])

  // ⌘B hides the side bar for a wide diff in a narrow window. It works while a
  // comment is being typed too, where useKeys is silent, so it registers itself.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.altKey || e.shiftKey || e.key.toLowerCase() !== 'b') return
      e.preventDefault()
      toggleSide()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [toggleSide])

  const toggleStyle = useCallback(() => {
    if (oneColumn) return setToast('no room for two columns: close the panel on the right first')
    setDiffStyle((s) => (s === 'split' ? 'unified' : 'split'))
  }, [oneColumn, setDiffStyle])

  // m and S change the review for good from one stray key: the first press
  // says what would happen, a second one within a few seconds does it
  const upsertRef = useRef<(c: Comment) => void>(() => {})
  const armed = useRef<{ key: string; until: number } | null>(null)
  const twice = useCallback((key: string, ask: string, run: () => unknown) => {
    const now = Date.now()
    if (armed.current?.key === key && now < armed.current.until) {
      armed.current = null
      return void run()
    }
    // as long as the toast asking for it stays up
    armed.current = { key, until: now + 2500 }
    setToast(ask)
  }, [])

  // r, e and R act on the comment ] or [ last landed on, while it is on screen:
  // resolving a thread you cannot see is a guess, not a review
  const currentThread = useCallback(() => {
    const c = lastComment ? comments.find((x) => x.id === lastComment) : undefined
    const el = c && document.getElementById(`comment-${c.id}`)
    const view = pageScroller()?.getBoundingClientRect()
    const r = el?.getBoundingClientRect()
    if (!c || !r || !view || r.height === 0 || r.bottom < view.top || r.top > view.bottom) {
      setToast('press ] to go to a comment first')
      return null
    }
    return c
  }, [lastComment, comments])
  const threadAction = useCallback(
    (mode: 'reply' | 'edit') => {
      const c = currentThread()
      if (!c) return
      holdKeys(`${mode}:${c.id}`)
      window.dispatchEvent(new CustomEvent('lods:thread', { detail: { id: c.id, mode } }))
    },
    [currentThread],
  )
  const toggleResolved = useCallback(() => {
    const c = currentThread()
    if (!c) return
    const status = c.status === 'resolved' ? 'open' : 'resolved'
    api.updateComment(c.id, { status }).then((u) => {
      upsertRef.current(u)
      setToast(status === 'resolved' ? 'resolved: ] goes to the next open comment' : 'reopened')
    }, (e) => setToast(`Could not update that comment: ${errorText(e)}`))
  }, [currentThread])

  // Comment where the reviewer actually is, without hunting for a hover target.
  // Code just selected comes first, then the cursor, then the first change in
  // view: a cursor left behind by the wheel would throw the page back to it.
  const commentHere = useCallback(() => {
    if (!page || !active || loadingDiff) return
    if (collapsed.has(active)) return setToast(HELD)
    const inView = (p: Lines) => isInView(active, p.side, p.startLine ?? p.lineNumber, p.lineNumber)
    const sel = selectedCode()
    const picked = sel?.path === active && sel.side && sel.line && JSON.stringify(sel) !== passed.current ? span(sel.side, sel.startLine ?? sel.line, sel.line) : null
    const at = cursor.current && commentPlace(blocks, cursor.current)
    let place = picked && inView(picked) ? picked : at && inView(at) ? at : null
    if (!place) {
      const seen = linesInView(active).find((l) => l.changed)
      if (!seen) return setToast('press n to move to a change first')
      const next = { path: active, side: seen.side, line: seen.line }
      moveCursor(next)
      place = commentPlace(blocks, next)
    }
    openBox(cardOf(commit, active), page, place)
  }, [page, active, loadingDiff, collapsed, blocks, commit, moveCursor])

  // the arrows walk the lines of the file; with Shift they pick a run of them, for c or i
  const moveLine = useCallback((e: KeyboardEvent) => {
    if (!page || !active || loadingDiff || collapsed.has(active)) return
    const d = e.key === 'ArrowDown' ? 1 : -1
    const at = cursor.current
    if (!at || !isInView(active, at.side, at.line, at.line)) {
      const lines = linesInView(active)
      const clear = lines.filter((l) => !l.cut)
      const seen = (clear.length ? clear : lines).at(d === 1 ? 0 : -1)
      return seen && moveCursor({ path: active, side: seen.side, line: seen.line, from: seen.line })
    }
    const next = nextLine(lineStops(page), at, d, e.shiftKey, topIn(active))
    if (!next) return
    moveCursor({ path: active, ...next, from: e.shiftKey ? at.from ?? at.line : next.line })
    followLine(active, at, next, d)
  }, [page, active, loadingDiff, collapsed, moveCursor])

  // where a question asked at this place would put its comment, code and all, so it is found again when the answer comes
  const placeFor = useCallback((c: AskContext): AskPlace | undefined => {
    const file = wholeOf(c.path)
    if (!file || !c.line || !c.side) return
    const at = c.code || c.startLine ? span(c.side, c.startLine ?? c.line, c.line) : commentPlace(changeBlocks(file), { path: c.path, side: c.side, line: c.line })
    return { ...at, ...quoteOf(file, at) }
  }, [wholeOf])
  // an answer becomes a comment only by way of a box, for the reviewer to cut down and post
  const commentFromAnswer = useCallback((path: string, was: AskPlace, text: string) => {
    const file = wholeOf(path)
    if (!file) return setToast(`That file is not in this view any more: ${path}`)
    pushHere()
    openLines(path, file, placeBox(was, file))
    openBox(cardOf(commit, path), file, was, text)
  }, [wholeOf, openLines, commit, pushHere])

  // no pick copies every unresolved comment; a pick from the comments panel copies exactly that.
  // Handing over from the finish panel marks a round too: marked after the agent's edits, it would hide them
  const copyForAgent = useCallback((picked?: Comment[], handOver = false) => {
    const list = picked ?? placed.filter((c) => c.status !== 'resolved')
    // from the palette, the summary written in the finish panel still leads
    const note = picked ? '' : summary
    const text = agentPrompt(list, meta?.branch, note, location.origin)
    if (!text) return setToast('no unresolved comments to copy')
    const what = [...(list.length ? [`${list.length} comment${list.length > 1 ? 's' : ''}`] : []), ...(note.trim() ? ['the summary'] : [])].join(' and ')
    navigator.clipboard.writeText(text).then(
      () => {
        if (note) summaryCopied(note)
        if (handOver) markReviewed(`copied ${what}`)
        else setToast(`copied ${what} for an AI agent`)
      },
      () => setToast('could not write to the clipboard'),
    )
  }, [placed, meta, summary, summaryCopied, markReviewed])

  const toView = files.filter((f) => !viewed.has(f.name)).length
  const viewShown = useCallback(() => {
    if (!toView) return setToast('every file shown is already viewed')
    markShownViewed()
    setToast(`${toView} file${toView > 1 ? 's' : ''} marked viewed: press z to undo`)
  }, [toView, markShownViewed])
  const toUnview = files.length - toView
  const unviewAll = useCallback(() => {
    setUnviewOpen(false)
    unviewShown()
    setToast(`${toUnview} file${toUnview > 1 ? 's' : ''} no longer viewed: press z to undo`)
  }, [toUnview, unviewShown])

  // The palette and the key map are the same actions reached two ways, so the
  // list is built from the handlers the keys already call.
  const commands = useMemo<Command[]>(
    () => [
      { id: 'split', label: `Diff layout: ${style === 'split' ? 'unified' : 'split'}`, hint: 's', run: toggleStyle },
      { id: 'wrap', label: `Long lines: ${wrapLines ? 'scroll' : 'wrap'}`, hint: 'w', run: () => setWrapLines((w) => !w) },
      { id: 'theme', label: 'Colour theme: next', hint: 't', run: () => setTheme((t) => (t === 'light' ? 'dark' : t === 'dark' ? 'system' : 'light')) },
      { id: 'round', label: 'Mark a review round', hint: 'm', run: () => markReviewed() },
      { id: 'scope', label: 'Review scope: choose folders', hint: 'o', run: () => setScopeOpen(true) },
      { id: 'scope-clear', label: 'Review scope: everything', run: () => setScope(EMPTY_SCOPE) },
      { id: 'viewed-all', label: `Mark every file shown as viewed (${toView})`, run: viewShown },
      { id: 'unview-all', label: `Unview every file shown (${toUnview})`, run: () => (toUnview ? setUnviewOpen(true) : setToast('no file shown is viewed')) },
      { id: 'undo-viewed', label: 'Take back the last viewed tick', hint: 'z', run: undoTick },
      { id: 'back', label: 'Go back to where you were before a jump', hint: '⌫', run: goBack },
      { id: 'next-unviewed', label: 'Go to the next file not viewed', hint: 'u', run: nextUnviewed },
      { id: 'finish', label: 'Finish review: progress, drafts, rounds, hand-off', run: () => setFinishOpen(true) },
      { id: 'submit', label: 'Submit review (publish drafts)', hint: 'S', run: submitReview },
      { id: 'side', label: 'Show or hide the side bar', hint: '⌘B', run: toggleSide },
      { id: 'explorer', label: 'Show the files', run: () => (setSideView('files'), openSide()) },
      { id: 'project', label: 'Browse project files', run: () => (setSideView('project'), openSide()) },
      { id: 'allcomments', label: 'Show every comment', run: () => (setSideView('comments'), openSide()) },
      { id: 'copy-agent', label: 'Copy unresolved comments as an AI agent prompt', run: () => copyForAgent() },
      { id: 'ask', label: `Ask ${agent.name} about this change`, hint: 'i', icon: AGENT_LOGO[agent.id], run: openAsk },
      { id: 'settings', label: 'Settings', hint: ',', run: () => setSettings(true) },
      { id: 'help', label: 'Keyboard shortcuts', hint: '?', run: () => setHelp(true) },
    ],
    [style, wrapLines, setWrapLines, toggleStyle, setTheme, markReviewed, submitReview, setSideView, openSide, toggleSide, setScope, toView, viewShown, toUnview, undoTick, goBack, copyForAgent, nextUnviewed, openAsk, agent.id, agent.name],
  )

  useKeys(
    useMemo(
      () => ({
        j: () => step(1),
        k: () => step(-1),
        n: () => hunk(1),
        p: () => hunk(-1),
        ArrowDown: moveLine,
        ArrowUp: moveLine,
        ']': () => jumpComment(1),
        '[': () => jumpComment(-1),
        c: commentHere,
        v: () => (active && viewed.has(active) ? toggleViewed(active) : viewAndGo()),
        z: undoTick,
        '⌘z': undoTick,
        h: tickHunk,
        x: () => active && toggleExpanded(active),
        s: toggleStyle,
        w: () => setWrapLines((w) => !w),
        t: () => setTheme((t) => (t === 'light' ? 'dark' : t === 'dark' ? 'system' : 'light')),
        m: () => twice('m', `press m again to mark review round ${(meta?.patchsets.at(-1)?.n ?? 0) + 1}`, () => markReviewed()),
        o: () => setScopeOpen(true),
        S: () => (draftsTotal ? twice('S', `press S again to submit ${draftsTotal} draft${draftsTotal > 1 ? 's' : ''}`, submitReview) : setToast('no drafts to submit')),
        u: nextUnviewed,
        i: openAsk,
        r: () => threadAction('reply'),
        e: () => threadAction('edit'),
        R: toggleResolved,
        // The filter lives in the files panel, so the key has to bring that
        // panel back before there is an input to focus.
        '/': () => {
          setSideView('files')
          openSide()
          setFindFile(Date.now())
        },
        ',': () => setSettings((v) => !v),
        '?': () => setHelp((h) => !h),
        // the empty list says Esc clears the filter, so it does from anywhere, not only from the field
        // and first of all lets go of the lines picked
        Escape: () => {
          const at = cursor.current
          if (at?.from !== undefined && at.from !== at.line) return moveCursor({ ...at, from: at.line })
          return help ? setHelp(false) : filter && !panelWidth.ref ? setFilter('') : panelWidth.ref && sym.close()
        },
        Backspace: () => (panelWidth.ref ? sym.back() : goBack()),
      }),
      [step, hunk, moveLine, moveCursor, jumpComment, commentHere, active, viewed, toggleViewed, viewAndGo, undoTick, goBack, toggleExpanded, tickHunk, markReviewed, submitReview, help, filter, panelWidth.ref, sym.close, sym.back, toggleStyle, openSide, setTheme, setWrapLines, twice, meta, draftsTotal, nextUnviewed, threadAction, toggleResolved, openAsk],
    ),
  )

  // A comment is the reviewer's work. A write that fails has to say so — the
  // box closes either way, and a silently dropped paragraph is unrecoverable.
  const failed = (what: string) => (e: unknown) => {
    setToast(`Could not ${what}: ${errorText(e)}`)
    loadComments()
  }

  // a write that carried the reviewer's text: the toast says the text is safe,
  // and the rejection tells the comment box to keep it for the next try
  const kept = (what: string) => (e: unknown) => {
    setToast(`Could not ${what}: ${errorText(e)}. Your text is kept in its box.`)
    loadComments()
    throw e
  }

  const upsert = (c: Comment) =>
    setComments((prev) => (prev.some((x) => x.id === c.id) ? prev.map((x) => (x.id === c.id ? c : x)) : [...prev, c]))

  // the key handlers are built once per change of their inputs; they reach the latest upsert through this
  upsertRef.current = upsert

  // Resolved means settled, and an agent acts on open threads only: an answer
  // written on a settled one is an objection, and has to put it back.
  const postReply = (id: string, body: string) =>
    api.reply(id, body).then((c) => {
      upsert(c)
      if (c.status !== 'resolved') return
      return api.updateComment(id, { status: 'open' }).then(
        (u) => (upsert(u), setToast('Replied and reopened')),
        // the reply itself is safe, so the box must not keep it for a second try
        () => setToast('Could not reopen the thread. Your reply is posted: press R to reopen it.'),
      )
    }, kept('post that reply'))

  // What each card calls, read when it is called. Cards are memoised, and a
  // fresh closure per card per render made every card in the review render
  // again on each cursor move, each scroll past a file and each poll.
  const latest = useRef({ toggleExpanded, toggleHunk, showWhole, jumpComment, openRef, commit, upsert, postReply, kept, failed })
  latest.current = { toggleExpanded, toggleHunk, showWhole, jumpComment, openRef, commit, upsert, postReply, kept, failed }
  const cardActions = useRef(new Map<string, CardActions>())
  const actionsFor = (path: string): CardActions => {
    let a = cardActions.current.get(path)
    if (a) return a
    const l = () => latest.current
    a = {
      onExpand: () => l().toggleExpanded(path),
      onOpenWhole: () => l().openRef(path),
      onToggleHunk: (key) => l().toggleHunk(path, key),
      onWholeFile: (on) => l().showWhole(path, on),
      onGoComment: (id) => l().jumpComment(1, id),
      onAdd: (c) => api.addComment({ ...c, commit: l().commit }).then((saved) => {
        l().upsert(saved)
        // the thread you just wrote is the one r, e and R act on
        setLastComment(saved.id)
        focusThread(saved.id)
      }, l().kept('save that comment')),
      onUpdate: (id, fields) => api.updateComment(id, fields).then(l().upsert, fields.body !== undefined ? l().kept('update that comment') : l().failed('update that comment')),
      onReply: (id, body) => l().postReply(id, body),
      onDelete: (id) => api.deleteComment(id).then(() => setComments((p) => p.filter((c) => c.id !== id))).catch(l().failed('delete that comment')),
    }
    cardActions.current.set(path, a)
    return a
  }

  if (error) return <div className="center error">{error}</div>
  if (!meta) return <DiffSkeleton />

  // the cursor may be left in a file that is no longer in the change
  const here = focus?.path === active ? focus : null
  const hunkIn = here ? hunkAt(spans, here.side, here.line) : undefined

  const emptyMessage = (): ComponentProps<typeof Empty> => {
    if (q && scopedFiles.length)
      return { title: `No file matches “${filter}”`, hint: `${scopedFiles.length} files in scope. Press Esc to clear the filter.` }
    if (allFiles.length && !scopedFiles.length)
      return { title: 'Nothing in the review scope', hint: `All ${allFiles.length} files are outside it. Press o to choose folders.` }
    const pickBase = <button type="button" className="primary" onClick={chooseBase}>Choose what to compare against</button>
    if (commit === 'all' && meta.base && meta.baseError) return { title: `Cannot find ${meta.base}`, hint: 'Fetch it, or pick another base.', children: pickBase }
    if (diffError) return { title: 'Could not load this diff', hint: diffError, children: commit === 'all' && pickBase }
    const round = /^since:?(\d+)?/.exec(commit)
    if (round) {
      const n = round[1] ? Number(round[1]) : meta.patchsets.at(-1)?.n
      const ps = meta.patchsets.find((p) => p.n === n)
      return ps
        ? { title: `Nothing has changed since round ${ps.n}`, hint: `Marked ${ago(ps.at)}. Pick another round or “all” on the left.` }
        : { title: 'Nothing has changed since that round' }
    }
    if (oneCommit) return { title: 'Nothing to show for this commit', hint: 'It changes no files, or only ones left out of the review. Press v to move on.' }
    if (commit !== 'all') return { title: 'Nothing to show for these commits', hint: 'They change no files, or only ones left out of the review.' }
    if (meta.base) return { title: `No changes between ${meta.base} and the working tree`, children: pickBase }
    return {
      title: 'No uncommitted changes',
      hint: meta.lastBase ? `You last reviewed ${meta.branch} against ${meta.lastBase}.` : 'To review commits, compare against the branch they will merge into.',
      children: (
        <>
          {meta.lastBase && <button type="button" className="primary" onClick={() => changeBase(meta.lastBase!)}>Use {meta.lastBase} again</button>}
          {meta.lastBase ? <button type="button" onClick={chooseBase}>Choose another base</button> : pickBase}
        </>
      ),
    }
  }

  return (
    <div className="app">
      {sideShown && (
      <Sidebar
        meta={meta}
        onSettings={() => setSettings(true)}
        onHelp={() => setHelp(true)}
        // one remembered from an older lods may no longer exist
        view={sideView === 'comments' || sideView === 'project' ? sideView : 'files'}
        project={project}
        changed={inScope}
        reference={sym.current?.locations[sym.current.index].path ?? null}
        onProjectFile={openAny}
        onView={setSideView}
        commit={commit}
        commitsRead={commitsRead}
        onCommit={pickCommit}
        files={queue}
        totalFiles={scopedFiles.length}
        totalViewed={scopedFiles.filter((f) => viewed.has(f.name)).length}
        scope={isNarrowed(scope) ? { shown: scopedFiles.length, of: allFiles.length } : null}
        onScope={() => setScopeOpen(true)}
        active={active}
        viewed={viewed}
        hunkProgress={hunkProgress}
        changedSinceViewed={changedSinceViewed}
        comments={visible}
        allComments={placed}
        onCopyForAgent={copyForAgent}
        draftsTotal={draftsTotal}
        draftsHere={visible.filter((c) => c.status === 'draft').length}
        unsent={unsent}
        onUnsent={goToUnsent}
        onFile={goFile}
        onComment={goToComment}
        theme={theme}
        onTheme={setTheme}
        onBase={changeBase}
        askBase={askBase}
        large={large}
        filter={filter}
        onFilter={setFilter}
        findFile={findFile}
      />
      )}
      <section className={`stage${narrow ? ' is-narrow' : ''}`} aria-label="Review">
      <header className="stage-head">
        {!sideShown && <IconButton icon={Icon.explorer} label="Show the side bar  (⌘B)" onClick={openSide} />}
        <div className="stage-file" ref={setHeadSlot} />
        <div className="stage-tools">
          <IconButton
            icon={style === 'split' ? Icon.unified : Icon.split}
            label={style === 'split' ? 'Show the diff as one column  (s)' : 'Show the diff side by side  (s)'}
            onClick={toggleStyle}
          />
          <button
            type="button"
            className={`ghost ask-toggle${panelWidth.ask ? ' on' : ''}`}
            aria-pressed={panelWidth.ask > 0}
            aria-label="Ask"
            // pressing it must not drop the selected code the question is about
            onMouseDown={(e) => e.preventDefault()}
            onClick={panelWidth.ask ? closeAsk : openAsk}
            title={`Ask ${agent.name} about this change  (i)`}
          >
            <AgentLogo agent={agent.id} size={15} />
            <span className="ask-word">Ask</span>
          </button>
          <FinishReview
            meta={meta}
            commit={commit}
            files={scopedFiles}
            viewed={viewed}
            hunkProgress={hunkProgress}
            allComments={comments}
            draftsTotal={draftsTotal}
            unsent={unsent}
            onUnsent={goToUnsent}
            onSubmitReview={submitReview}
            onMarkRound={() => markReviewed()}
            summary={summary}
            onSummary={setSummary}
            onCopyForAgent={() => copyForAgent(undefined, true)}
            onNextUnviewed={nextUnviewed}
            onUndoTick={ticks.current.length ? undoTick : undefined}
            open={finishOpen}
            onOpen={setFinishOpen}
          />
        </div>
      </header>
      <main className="main">
        {loadingDiff || !loaded ? (
          <DiffSkeleton />
        ) : gone && stranded ? (
          <GoneDraft
            key={gone.name}
            path={gone.name}
            drafts={stranded}
            onCopied={(ok) => setToast(ok ? 'copied what you wrote' : 'could not write to the clipboard')}
            onDiscard={() => {
              const card = cardOf(commit, gone.name)
              for (const b of boxesOf(card)) closeBox(card, b.id)
              const next = after?.path ?? queue[0]?.name
              next ? openAt(next) : setActive(null)
            }}
          />
        ) : !page ? (
          <Empty {...emptyMessage()} />
        ) : (
          // keyed by the file, so each one opens at its top with nothing left over from the last
          <Virtualizer key={`${commit}:${page.name}`} className="scroll" contentClassName="content">
            {/* Remount when a file is upgraded from hunk-only to whole-file,
                and when the file itself changes on disk: the renderer does not
                re-process a fileDiff changed in place. The syntax theme is in
                the key for the same reason: token colours are written into
                each span as it is tokenised. */}
            <FileBoundary key={`${versions.get(page.name) ?? page.name}:${page.isPartial ? 'part' : 'full'}:${codeTheme.light}/${codeTheme.dark}`} name={page.name}>
              <FileCard
                file={page}
                headSlot={headSlot}
                languages={meta.languages}
                diagnostics={diagnosticsPref ?? meta.diagnostics}
                diffStyle={style}
                wrapLines={wrapLines}
                themeType={theme}
                codeTheme={codeTheme}
                viewed={viewed.has(page.name)}
                changedSinceViewed={changedSinceViewed.has(page.name)}
                collapsed={collapsed.has(page.name)}
                changedLines={changedLines(page)}
                largeBytes={large[page.name]}
                {...actionsFor(page.name)}
                hunksViewed={hunksViewed[page.name] ?? NO_HUNKS}
                comments={commentsByFile.get(page.name) ?? NO_COMMENTS}
                cursorAt={here}
                wholeFile={whole.has(page.name)}
                reveal={revealFile?.path === page.name ? revealFile : null}
                currentComment={lastComment}
                view={commit}
                onCursor={pickLine}
                onTokenClick={sym.tokenClick}
                onTokenEnter={sym.tokenEnter}
                onTokenLeave={sym.tokenLeave}
                onTokenMenu={diffMenu}
              />
            </FileBoundary>
            <Ruler files={shownFiles} comments={visible} />
          </Virtualizer>
        )}
        {find && !find.panel && !loadingDiff && find.path === page?.name && (
          <FindBar
            key={find.path}
            file={page}
            seed={find.seed}
            onOpen={(path, all) => {
              if (all && !whole.has(path)) unfolded.current = path
              openFile(path, all)
            }}
            onClose={(folded) => {
              if (!folded && unfolded.current === find.path) showWhole(find.path, false)
              setFind(null)
            }}
          />
        )}
      </main>
      <ActionBar
        meta={meta}
        offline={offline}
        unsaved={unsaved}
        diffError={page ? diffError : null}
        empty={!page}
        blame={here && blame ? { line: here.line, ...blame } : null}
        hunk={hunkIn && !collapsed.has(active!) ? spans.indexOf(hunkIn) + 1 : 0}
        hunks={active && (collapsed.has(active) || large[active]) ? null : spans.length}
        onHunk={hunk}
        viewed={!!active && viewed.has(active)}
        next={nextUp}
        nextCommit={active || (!scopedFiles.length && !diffError) ? commitUp : null}
        onForward={viewAndGo}
        onUnview={() => active && toggleViewed(active)}
      />
      {sym.notice && <div className="notice" role="status" aria-live="polite">{sym.notice}</div>}
      {toast && <Toast text={toast} onDone={() => setToast(null)} />}
      </section>
      {sym.current && (
        <RefPanel
          key={`${codeTheme.light}/${codeTheme.dark}`}
          target={sym.current}
          {...frame('ref')}
          depth={sym.depth}
          themeType={theme}
          codeTheme={codeTheme}
          onBack={sym.back}
          onClose={sym.close}
          onSelect={sym.select}
          wrapLines={wrapLines}
          changed={allPaths}
          inScope={inScope}
          onDiff={openInDiff}
          find={find?.panel ? find : null}
          onFindClose={() => setFind(null)}
          onTokenClick={sym.tokenClick}
          onTokenEnter={sym.tokenEnter}
          onTokenLeave={sym.tokenLeave}
          onTokenMenu={sym.openMenu}
        />
      )}
      <AskPanel
        {...ask}
        {...frame('ask')}
        agent={agent}
        onClose={closeAsk}
        chatKey={`lods:ask:${meta.repoName}:${meta.branch}`}
        commit={commit}
        cursor={here}
        active={active}
        nothing={!loadingDiff && !allFiles.length}
        paths={inScope}
        onGo={visit}
        project={projectPaths}
        onRead={openRef}
        placeFor={placeFor}
        onComment={commentFromAnswer}
      />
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
          onComment={sym.menu.inDiff && (() => {
            const { path, line, removed } = sym.menu!
            const side = removed ? 'deletions' : 'additions'
            sym.closeMenu()
            if (!page || page.name !== path) return
            pickLine({ path, side, line, from: line })
            openBox(cardOf(commit, path), page, { side, lineNumber: line })
          })}
          onClose={sym.closeMenu}
        />
      )}
      {sym.hover && (
        <div className="hover-card" style={{ left: sym.hover.x, top: sym.hover.y }}>
          <pre>{sym.hover.text}</pre>
          {sym.hover.docs && <div className="dim">{sym.hover.docs}</div>}
        </div>
      )}
      <Orphan
        comment={orphan}
        onClose={() => setOrphanId(null)}
        onUpdate={(id, fields) => api.updateComment(id, fields).then(upsert, fields.body !== undefined ? kept('update that comment') : failed('update that comment'))}
        onReply={postReply}
        onDelete={(id) =>
          api
            .deleteComment(id)
            .then(() => setComments((prev) => prev.filter((c) => c.id !== id)))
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
        wrapLines={wrapLines}
        onWrapLines={setWrapLines}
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
      <ConfirmUnview open={unviewOpen} count={toUnview} onClose={() => setUnviewOpen(false)} onConfirm={unviewAll} />
      <Help open={help} onClose={() => setHelp(false)} />
      <Palette files={scopedFiles.map((f) => f.name)} project={project} onOpen={loadProject} commands={commands} onFile={openAny} />
    </div>
  )
}
