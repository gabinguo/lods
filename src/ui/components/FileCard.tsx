import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { FileDiff } from '@pierre/diffs/react'
import type { AnnotationSide, DiffLineAnnotation, FileDiffMetadata, OnDiffLineClickProps, OnTokenEventProps, SelectedLineRange, VirtualFileMetrics } from '@pierre/diffs'
import type { Comment } from '../../types'
import type { DiffStyle } from '../App'
import type { Cursor } from '../hunkNav'
import type { MenuAt, TokenAt } from '../useSymbols'
import { lang, type Diagnostic } from '../api'
import { Thread } from './Thread'
import { CommentBox } from './CommentBox'
import { NoText } from './NoText'
import { around } from '../lineNow'
import { boxesOf, cardOf, closeBox, draftOf, openBox, placeBox, quoteOf, sendBox, useBoxes, type Box } from '../boxes'
import type { Lines } from '../pickLines'
import { where } from '../where'
import { inHunk, sideLines, type Placed } from '../anchor'
import { isLockfile } from '../diffStat'
import { CommentMenu } from './CommentMenu'
import { DIFF_CSS, THEME, type CodeTheme, type ThemeChoice } from './theme'
import { tokenAtPoint } from './tokenAtPoint'
import { DiffStat, IconButton, ProgressRing, StatusWord } from './ui'
import { Icon } from '../icons'
import { LINE_ROW, lineOf, rowSelector } from '../diffDom'
import { diffStat } from '../diffStat'
import { hunkSpans, viewedHunks } from '../viewed'
import { MATCH_HIGHLIGHT, rowsPainted } from '../selectionMatches'
import { FIND_CURRENT, FIND_HIGHLIGHT } from './FindBar'
import { publishDiags } from './Ruler'

type Anno = Placed | { box: Box } | { diag: Diagnostic } | { hunk: string; nth: number }

export interface SymbolHandlers {
  onTokenClick: (at: TokenAt, e: MouseEvent) => void
  onTokenEnter: (at: TokenAt, el: HTMLElement) => void
  onTokenLeave: () => void
  onTokenMenu: (at: MenuAt) => void
}

interface Props extends SymbolHandlers {
  file: FileDiffMetadata
  /** the view being reviewed (all, a commit, a round): an open comment box belongs to one */
  view: string
  /** extensions the server can type-check */
  languages: string[]
  /** whether to show type errors at all */
  diagnostics: boolean
  diffStyle: DiffStyle
  /** wrap long lines instead of scrolling them */
  wrapLines: boolean
  /** light / dark / follow the OS, chosen in the sidebar */
  themeType: ThemeChoice
  /** syntax colours for each appearance mode, chosen in Settings */
  codeTheme: CodeTheme
  /** the bar over the diff: the file names itself there, beside the page's own controls */
  headSlot: HTMLElement | null
  viewed: boolean
  /** viewed once, but the file has changed since — so the tick is gone */
  changedSinceViewed: boolean
  collapsed: boolean
  changedLines: number
  onExpand: () => void
  /** size of an untracked file too big to come with the diff */
  largeBytes?: number
  /** read the file beside the review */
  onOpenWhole: () => void
  /** keys of the hunks ticked off in this file; see hunkSpans */
  hunksViewed: readonly string[]
  onToggleHunk: (key: string) => void
  comments: Placed[]
  /** the keyboard cursor, when it is in this file: marked in the gutter so n, c and h have a visible place */
  cursorAt: Cursor | null
  /** a request to open this file, sent when a jump lands in it */
  reveal: { nonce: number } | null
  /** every line is shown, not only the changes; the page remembers it for a rebuilt card */
  wholeFile: boolean
  onWholeFile: (on: boolean) => void
  /** the comment the review is parked on, wherever it lives */
  currentComment: string | null
  /** ask the review to go to one comment: it unfolds, scrolls and marks it */
  onGoComment: (id: string) => void
  /** a rejected promise means the comment was not saved, and its text is kept */
  onAdd: (c: { filePath: string; side: AnnotationSide; lineNumber: number; startLine?: number; lineContent: string; context?: Comment['context']; body: string }) => unknown
  onUpdate: (id: string, fields: { body?: string; status?: Comment['status'] }) => unknown
  onReply: (id: string, body: string) => unknown
  onDelete: (id: string) => void
  onCursor: (c: Cursor) => void
}

/**
 * Which line the pointer is level with. Matching on vertical position rather
 * than on what is directly under the cursor, because the drag runs down the
 * gutter and gutter cells carry no line number of their own — and because the
 * pointer may leave the file horizontally mid-drag.
 */
function lineAt(hostEl: HTMLElement | null, y: number, side: AnnotationSide): number | null {
  const sr = hostEl?.querySelector('diffs-container')?.shadowRoot
  if (!sr) return null
  // split view prints an unchanged line in both columns, under a number of its own in each
  const column = sr.querySelector(`[data-${side}]`) ?? sr
  let best: { line: number; distance: number } | null = null
  for (const row of column.querySelectorAll<HTMLElement>(LINE_ROW)) {
    const type = row.dataset.lineType ?? ''
    // Context lines belong to both sides; changed lines only to their own.
    if (type.startsWith('change') && (type.includes('deletion') ? 'deletions' : 'additions') !== side) continue
    const n = lineOf(row)
    if (!Number.isFinite(n) || n <= 0) continue
    const r = row.getBoundingClientRect()
    if (r.height === 0) continue
    if (y >= r.top && y <= r.bottom) return n
    // Past the end of the file, keep the nearest row so the drag still lands.
    const distance = y < r.top ? r.top - y : y - r.bottom
    if (!best || distance < best.distance) best = { line: n, distance }
  }
  return best?.line ?? null
}

/**
 * The comment control ships pinned to the right of the gutter, where it lands
 * on top of the line numbers and is a poor drag target. Move it to the empty
 * left side of the gutter and give it the full row height, so it can be hit
 * and dragged without hiding anything.
 *
 * Built once: the renderer diffs its options by identity, so a fresh string
 * here would count as an options change on every render.
 */
const UNSAFE_CSS = `
  ${DIFF_CSS}
  /* the sizes METRICS below describes: nothing sits above the
     code, and a separator is a 30px bar 4px off the rows around it */
  [data-code] { padding-top: 0; }
  [data-separator="line-info"] { height: 30px; margin-block: 4px; }
  [data-separator="line-info"][data-separator-first] { margin-top: 0; }
  [data-separator="line-info"][data-separator-last] { margin-bottom: 0; }
  [data-gutter-utility-slot] { justify-content: flex-start; left: 2px; right: auto; width: 1lh; }
  [data-utility-button] { margin-right: 0; width: 1lh; height: 1lh; }
  ::highlight(${MATCH_HIGHLIGHT}) { background-color: light-dark(#7cb8ffaa, #add6ff66); }
  ::highlight(${FIND_HIGHLIGHT}) { background-color: light-dark(#ea5c0055, #ea5c0055); }
  ::highlight(${FIND_CURRENT}) { background-color: light-dark(#f8c400cc, #f8c40099); color: light-dark(#000, #fff); }
`

/**
 * the renderer lays a file out from these numbers before it has painted a row,
 * and the ruler and comment jumps read that layout back. They have to describe
 * what DIFF_CSS draws (no header of the renderer's own, 30px separators 4px
 * off the code, 8px under the last row) or every mark below a separator lands
 * a few pixels further off than the one before.
 */
const METRICS: VirtualFileMetrics = { hunkLineCount: 50, lineHeight: 20, diffHeaderHeight: 0, hunkSeparatorHeight: 30, spacing: 4, paddingTop: 0, paddingBottom: 8 }

/**
 * A callback with a fixed identity that always runs the latest body. The
 * renderer compares its options object key by key and re-renders the whole
 * diff when anything differs, so a handler that is a new closure each render
 * would repaint every file on every keystroke — and flash the selection away
 * and back on every pointer move of a range drag.
 */
function useEvent<A extends unknown[], R>(fn: (...args: A) => R): (...args: A) => R {
  const ref = useRef(fn)
  // After the commit, not during the render: a render React throws away must
  // not leave its callback behind. These only ever run from pointer events,
  // which is long after the commit either way.
  useLayoutEffect(() => { ref.current = fn })
  return useCallback((...args: A) => ref.current(...args), [])
}

function newSideLines(file: FileDiffMetadata): Set<number> {
  const s = new Set<number>()
  for (const h of file.hunks) for (let i = 0; i < h.additionCount; i++) s.add(h.additionStart + i)
  return s
}

export const FileCard = memo(function FileCard(props: Props) {
  const { file, languages, diagnostics: showDiags, diffStyle, viewed, collapsed, changedLines, comments, wholeFile } = props
  // The card is rebuilt whenever the file or the theme changes under it, so
  // which comment boxes are open is kept outside it, and so is their text.
  const card = cardOf(props.view, file.name)
  const kept = useBoxes(card)
  const boxes = useMemo(() => kept.filter((b) => !b.sending).map((b) => placeBox(b, file)), [kept, file])
  const [selection, setSelection] = useState<SelectedLineRange | null>(null)
  const [selBox, setSelBox] = useState<{ x: number; y: number } | null>(null)
  // a box between the hunks was opened while they were showing, and is only drawn while they do
  useEffect(() => {
    if (!file.isPartial && boxesOf(card).some((b) => !inHunk(file, placeBox(b, file)))) props.onWholeFile(true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const host = useRef<HTMLDivElement>(null)
  // Where the last comment button was pressed, so shift-clicking a second one
  // covers everything between. Selecting line numbers works too, but it is a
  // gesture nobody discovers; this one is on the control you already clicked.
  const anchor = useRef<{ side: AnnotationSide; line: number } | null>(null)
  const drag = useRef<{ side: AnnotationSide; from: number; to: number } | null>(null)
  // Set by Escape: the renderer keeps dragging its own line-number selection
  // and would still report a range on release, so ignore it until it lets go.
  const cancelled = useRef(false)
  const [diags, setDiags] = useState<Diagnostic[]>([])

  useEffect(() => {
    const ext = file.name.slice(file.name.lastIndexOf('.'))
    if (!showDiags || !languages.includes(ext) || file.type === 'deleted' || collapsed) return setDiags([])
    lang.diagnostics(file.name).then(setDiags).catch(() => setDiags([]))
  }, [file.name, file.type, languages, collapsed, showDiags])

  // Escape drops a range selection, mid-drag included: a range is easy to start
  // by accident and there was otherwise no way back to a one-line comment.
  // Only listens while something is selected, so idle cards cost nothing.
  useEffect(() => {
    if (!selection) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      const t = e.target as HTMLElement
      if (t?.tagName === 'TEXTAREA' || t?.tagName === 'INPUT' || t?.isContentEditable) return
      // A modal owns Escape while it is open, the same rule useKeys follows.
      if (t?.closest?.('dialog[open]')) return
      // Nulling the drag stops the pending pointerup from reopening the range.
      drag.current = null
      anchor.current = null
      cancelled.current = true
      dropRange()
      e.stopPropagation()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [selection])

  // Comments of this file in reading order. Walking them is the review's job,
  // not the card's: one owner of "where am I" means the header, the keyboard
  // and the picker can never disagree.
  const fileThreads = comments.filter((c) => c.lineNumber === 0)
  const threads = [...comments].sort((a, b) => a.lineNumber - b.lineNumber)
  const at = threads.findIndex((c) => c.id === props.currentComment)
  // on lines between the hunks: without a word about them they look lost
  const unshown = wholeFile ? [] : threads.filter((c) => !inHunk(file, c))
  // with those whose code went with every line of its side
  const fileBoxes = boxes.filter((b) => b.lineNumber === 0)
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null)
  const stepComment = (d: 1 | -1) => {
    if (!threads.length) return
    const i = at < 0 ? (d === 1 ? 0 : threads.length - 1) : (at + d + threads.length) % threads.length
    props.onGoComment(threads[i].id)
  }

  // A jump closes the picker: leaving it open over content that has just
  // scrolled away makes it point at the wrong thing.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (props.reveal) setMenu(null)
  }, [props.reveal?.nonce])

  // The cursor stays marked, not only flashed: after n the eye has to find the
  // line again, and c and h act on it. The renderer owns its rows and repaints
  // them as they scroll, so the mark is a rule in its shadow root, not a class.
  const cursorSide = props.cursorAt?.side
  const cursorLine = props.cursorAt?.line
  const cursorFrom = props.cursorAt?.from ?? cursorLine
  useEffect(() => {
    let frame = 0
    let tries = 0
    const paint = () => {
      const sr = host.current?.querySelector('diffs-container')?.shadowRoot
      if (!sr) return void (tries++ < 20 && (frame = requestAnimationFrame(paint)))
      let style = sr.querySelector<HTMLStyleElement>('style[data-lods-cursor]')
      if (!style) {
        style = document.createElement('style')
        style.dataset.lodsCursor = ''
        sr.append(style)
      }
      if (!cursorLine) return void (style.textContent = '')
      const [lo, hi] = [Math.min(cursorLine, cursorFrom!), Math.max(cursorLine, cursorFrom!)]
      const rows = Array.from({ length: Math.min(hi - lo, 1000) + 1 }, (_, i) => lo + i).map((n) => cursorSide === 'deletions'
        ? `[data-column-number="${n}"][data-line-type="change-deletion"], [data-deletions] [data-column-number="${n}"][data-line-type^="context"]`
        // an unchanged row is on both sides in split view, under a number of its own on each
        : `[data-column-number="${n}"][data-line-type="change-addition"], [data-column-number="${n}"][data-line-type^="context"]:not([data-deletions] *)`).join(',')
      style.textContent = `:is(${rows}) { box-shadow: inset 3px 0 0 var(--accent, #0969da); background-color: color-mix(in srgb, var(--accent, #0969da) 22%, transparent) !important; color: var(--accent, #0969da) !important; font-weight: 700; }`
    }
    paint()
    return () => cancelAnimationFrame(frame)
  }, [cursorSide, cursorLine, cursorFrom, diffStyle, collapsed])

  const dropMarks = () => {
    setSelection(null)
    setSelBox(null)
    anchor.current = null
  }

  /** let go of a range picked for a comment, back to the one line the cursor is on */
  const dropRange = useEvent(() => {
    dropMarks()
    const at = props.cursorAt
    if (at?.from !== undefined && at.from !== at.line) props.onCursor({ ...at, from: at.line })
  })

  /** open the box for lines the pointer picked, and leave the cursor on them, so c means the same ones */
  const comment = (p: Lines) => {
    props.onCursor({ path: file.name, side: p.side, line: p.lineNumber, from: p.startLine ?? p.lineNumber })
    openBox(card, file, p)
  }

  const onLineClick = useEvent((l: OnDiffLineClickProps) => {
    const { lineNumber: line, annotationSide: side } = l
    props.onCursor({ path: file.name, side, line, from: line })
    // lines marked before are not the ones pointed at now
    if (selection && (line < Math.min(selection.start, selection.end) || line > Math.max(selection.start, selection.end))) dropMarks()
  })

  // Releasing a drag that covered several lines opens the comment there and
  // then: pressing in the gutter and dragging is the gesture people arrive
  // expecting, and it should finish the job.
  const onLineSelectionEnd = useEvent((range: SelectedLineRange | null) => {
    // Release after an Escape: swallow the range and take the cancel off.
    if (cancelled.current) return void (cancelled.current = false)
    if (!range || range.start === range.end) return
    const lo = Math.min(range.start, range.end)
    const hi = Math.max(range.start, range.end)
    // the side the drag ended on: in split view a range of removed lines is on the old side
    const side = range.endSide ?? range.side ?? 'additions'
    anchor.current = { side, line: hi }
    comment({ side, lineNumber: hi, startLine: lo })
  })

  // Fires on every row the drag crosses. With the selection driven from here
  // the renderer paints nothing on its own, so without this the range only
  // appears once the pointer is released.
  const onLineSelectionChange = useEvent((range: SelectedLineRange | null) => {
    if (!cancelled.current) setSelection(range)
  })

  const onLineSelected = useEvent((range: SelectedLineRange | null) => {
    if (cancelled.current) return
    setSelection(range)
    // Anchor the range action to the last selected row, so it appears where
    // the pointer just finished rather than somewhere arbitrary.
    if (!range || range.start === range.end) return setSelBox(null)
    const sr = host.current?.querySelector('diffs-container')?.shadowRoot
    const row = sr?.querySelector<HTMLElement>(rowSelector(Math.max(range.start, range.end)))
    const r = row?.getBoundingClientRect()
    setSelBox(r ? { x: r.right + 8, y: r.bottom } : null)
  })

  /** the symbol under the pointer, with what a lookup needs to find its line in the working tree */
  const tokenHere = (e: { clientX: number; clientY: number }, p?: OnTokenEventProps<'diff'>): TokenAt | null => {
    const at = tokenAtPoint(host.current, e.clientX, e.clientY)
      ?? (p?.side === 'additions' ? { line: p.lineNumber, col: p.lineCharStart, symbol: p.tokenText, side: p.side } : null)
    if (!at) return null
    return { path: file.name, line: at.line, col: at.col, symbol: at.symbol, removed: at.side === 'deletions', around: around(sideLines(file, 'additions').slice(1), at.line) }
  }

  const onTokenClick = useEvent((p: OnTokenEventProps<'diff'>, e: MouseEvent) => {
    const at = tokenHere(e, p)
    if (at) props.onTokenClick(at, e)
  })

  const onTokenEnter = useEvent((p: OnTokenEventProps<'diff'>, e: MouseEvent) => {
    // no hover card mid-drag: it lands under the pointer and the selection runs onto it
    const at = e.buttons ? null : tokenHere(e, p)
    // nor over a line still waiting for its colours, which is one token from end to end
    if (at && p.tokenElement.hasAttribute('style')) props.onTokenEnter(at, p.tokenElement)
  })

  const onTokenLeave = useEvent(() => props.onTokenLeave())

  // Rows drawn before their colours are kept by the renderer until the range of
  // rows on screen changes. Folding every line in or out changes which lines
  // those rows are, so it has to draw them again or it fails on ones it lacks.
  const renderer = useRef<{ clearRenderCache: () => void } | null>(null)
  const drawnWhole = useRef(wholeFile)
  if (drawnWhole.current !== wholeFile) {
    drawnWhole.current = wholeFile
    renderer.current?.clearRenderCache()
  }
  const onPostRender = useCallback((el: HTMLElement, instance: unknown) => {
    renderer.current = (instance as { hunksRenderer: { clearRenderCache: () => void } }).hunksRenderer
    rowsPainted(el)
  }, [])

  // One options object for as long as the settings hold. The renderer treats
  // any change here as "re-render the whole file", so rebuilding it per render
  // repainted every diff on every selection step — which is what made a range
  // drag flash instead of grow.
  const options = useMemo(() => ({
    ...THEME,
    theme: props.codeTheme,
    diffStyle,
    overflow: props.wrapLines ? ('wrap' as const) : ('scroll' as const),
    // the file names itself in the bar over the page, not in the renderer's own header
    disableFileHeader: true,
    expansionLineCount: 20,
    expandUnchanged: wholeFile,
    enableGutterUtility: true,
    // Drag or shift-click line numbers to select a range, then comment on all
    // of it — the way a GitLab or GitHub range comment works.
    enableLineSelection: true,
    themeType: props.themeType,
    unsafeCSS: UNSAFE_CSS,
    onPostRender,
    onLineClick,
    onLineSelectionEnd,
    onLineSelectionChange,
    onLineSelected,
    onTokenClick,
    onTokenEnter,
    onTokenLeave,
  }), [props.codeTheme, props.themeType, diffStyle, props.wrapLines, wholeFile,
       onLineClick, onLineSelectionEnd, onLineSelectionChange, onLineSelected, onTokenClick, onTokenEnter, onTokenLeave, onPostRender])

  const inDiff = useMemo(() => {
    const shown = newSideLines(file)
    return diags.filter((d) => shown.has(d.line))
  }, [file, diags])
  const errors = inDiff.filter((d) => d.severity === 'error').length
  useEffect(() => {
    publishDiags(file.name, inDiff)
    return () => publishDiags(file.name, null)
  }, [file.name, inDiff])

  // A file with one hunk has nothing to tick but the file itself.
  const spans = useMemo(() => (file.hunks.length > 1 ? hunkSpans(file) : []), [file])
  const ticked = useMemo(() => viewedHunks(props.hunksViewed, spans, viewed), [props.hunksViewed, spans, viewed])

  // Two things are painted onto rows the renderer owns: a hunk already read
  // steps back, so what is left to read stands out, and the lines an unsettled
  // comment covers are tinted in the gutter, so a range comment shows its range.
  // The rows live in the renderer's shadow root and come and go as it scrolls,
  // so they are styled by a stylesheet handed to that root rather than by
  // touching them: nothing to redo when a row is repainted, and the renderer,
  // which rebuilds a file for any change to its options, never hears of it.
  const marks = useRef<{ sheet: CSSStyleSheet; css: string } | null>(null)
  useEffect(() => {
    const root = host.current?.querySelector('diffs-container')?.shadowRoot
    if (!root || typeof CSSStyleSheet === 'undefined') return
    const read = viewed ? [] : spans.filter((s) => ticked.has(s.key)).flatMap((s) =>
      Array.from({ length: s.rows.count }, (_, i) => `[data-line-index^="${s.rows.from + i},"]`))
    // a line number names a row only together with its side: unified view prints
    // both sides in one gutter, split view prints the old numbers in its own column
    const noted = comments.filter((c) => c.lineNumber > 0 && c.status !== 'resolved' && !c.outdated).flatMap((c) =>
      Array.from({ length: Math.min(c.lineNumber - (c.startLine ?? c.lineNumber), 500) + 1 }, (_, i) => {
        const n = `[data-column-number="${c.lineNumber - i}"]`
        return c.side === 'deletions'
          ? `[data-unified] ${n}[data-line-type*="deletion"],[data-deletions] ${n}`
          : `[data-unified] ${n}:not([data-line-type*="deletion"]),[data-additions] ${n}`
      }))
    const css =
      (read.length ? `${read.join(',')} { opacity: .5; }` : '') +
      (noted.length ? `${noted.join(',')} { background-color: var(--accent-soft); color: var(--accent-ink); }` : '')
    marks.current ??= { sheet: new CSSStyleSheet(), css: '' }
    if (!root.adoptedStyleSheets.includes(marks.current.sheet)) root.adoptedStyleSheets = [...root.adoptedStyleSheets, marks.current.sheet]
    if (marks.current.css === css) return
    marks.current.sheet.replaceSync(css)
    marks.current.css = css
  })

  // Memoised for the same reason as the options: a fresh array here is a
  // fresh set of annotations to the renderer, and it rebuilds every row.
  const annotations = useMemo(() => [
    ...comments.filter((c) => c.lineNumber > 0).map((c) => ({ side: c.side, lineNumber: c.lineNumber, metadata: c as Anno })),
    ...inDiff.map((d) => ({ side: 'additions' as const, lineNumber: d.line, metadata: { diag: d } as Anno })),
    ...boxes.filter((b) => b.lineNumber > 0).map((box) => ({ side: box.side, lineNumber: box.lineNumber, metadata: { box } as Anno })),
    // the tick closes its hunk, under the last row; whether it is ticked is read
    // when it is drawn, so ticking one does not rebuild the rows
    // split view reads left to right, so there the tick goes under the old side
    // when the hunk has one: under the new side it sat alone in the right column
    ...spans.map((s, i) => {
      const left = diffStyle === 'split' && s.deletions.to >= s.deletions.from
      const at = left ? { side: 'deletions' as const, line: s.deletions.to } : s.anchor
      return { side: at.side, lineNumber: at.line, metadata: { hunk: s.key, nth: i + 1 } as Anno }
    }),
  ] as DiffLineAnnotation<Anno>[], [comments, inDiff, boxes, spans, diffStyle])

  // Only offered once the whole-file diff has loaded; a hunk-only diff has no
  // unchanged lines to show.
  const canExpand = !file.isPartial && file.type !== 'deleted'

  const stat = useMemo(() => diffStat(file), [file])

  const [copied, setCopied] = useState<false | 'ok' | 'failed'>(false)
  useEffect(() => {
    if (!copied) return
    const t = setTimeout(() => setCopied(false), 1200)
    return () => clearTimeout(t)
  }, [copied])

  // the directory reads as context and the file name as the subject
  const slash = file.name.lastIndexOf('/') + 1

  const head = (
    <div className="file-head">
      <span role="heading" aria-level={1} className="file-path mono" title={file.prevName ? `${file.prevName} → ${file.name}` : file.name}>
        {file.prevName && (
          <>
            <span className="file-prev"><bdi>{file.prevName}</bdi></span>
            <Icon.arrowRight size={12} className="file-rename" aria-label="renamed to" />
          </>
        )}
        {slash > 0 && <span className="file-dir"><bdi>{file.name.slice(0, slash)}</bdi></span>}
        <span className="file-base">{file.name.slice(slash)}</span>
      </span>
      <StatusWord type={file.type} />
      {/* how big a change is, is half of deciding how to read it */}
      {file.hunks.length > 0 && <DiffStat add={stat.add} del={stat.del} />}
      <IconButton
        className="file-copy sm"
        icon={copied === 'ok' ? Icon.check : copied === 'failed' ? Icon.warning : Icon.copy}
        size={14}
        label={copied === 'ok' ? 'Copied' : copied === 'failed' ? 'Could not copy: the browser refused' : 'Copy path'}
        onClick={() => void navigator.clipboard?.writeText(file.name).then(() => setCopied('ok'), () => setCopied('failed'))}
      />
      <span className="file-gap" />
      {inDiff.length > 0 && (
        <span className={`diag-count ${errors ? 'err' : 'warn'}`} title={inDiff.map((d) => `L${d.line}: ${d.message}`).join('\n')}>
          <Icon.warning size={13} aria-hidden="true" />
          {errors ? `${errors} type error${errors > 1 ? 's' : ''}` : `${inDiff.length} warning${inDiff.length > 1 ? 's' : ''}`}
        </span>
      )}
      {props.changedSinceViewed && (
        <span className="changed-since" title="You marked this file viewed, then it changed. It needs another read.">
          Changed since viewed
        </span>
      )}
      {!viewed && ticked.size > 0 && (
        <span className="hunk-progress" title="Hunks of this file you have ticked as viewed. The last one ticks the file.">
          <span aria-hidden="true"><ProgressRing done={ticked.size} total={spans.length} size={13} /></span>
          {ticked.size} of {spans.length}<span className="head-word"> hunks</span>
        </span>
      )}
      {threads.length === 1 ? (
        // One comment needs no walking: the pill is the jump.
        <span className="comment-nav">
          <button type="button" className="count" onClick={() => props.onGoComment(threads[0].id)} title="Jump to this file’s comment">
            <Icon.comment size={13} aria-hidden="true" />1<span className="head-word"> comment</span>
          </button>
        </span>
      ) : threads.length > 1 ? (
        <span className="comment-nav">
          <IconButton className="step" icon={Icon.caretLeft} size={12} weight="bold" label="Previous comment in this file  ([)" onClick={() => stepComment(-1)} />
          <button
            type="button"
            className="count"
            aria-haspopup="menu"
            aria-expanded={!!menu}
            title="Pick a comment in this file"
            onClick={(e) => {
              const r = (e.currentTarget as HTMLElement).getBoundingClientRect()
              setMenu((m) => (m ? null : { x: r.left + r.width / 2, y: r.bottom + 4 }))
            }}
          >
            <Icon.comment size={13} aria-hidden="true" />
            {at < 0 ? <>{threads.length}<span className="head-word"> comments</span></> : `${at + 1} of ${threads.length}`}
          </button>
          <IconButton className="step" icon={Icon.caretRight} size={12} weight="bold" label="Next comment in this file  (])" onClick={() => stepComment(1)} />
          {menu && (
            <CommentMenu
              at={menu}
              threads={threads}
              current={props.currentComment}
              onClose={() => setMenu(null)}
              onPick={(i) => {
                setMenu(null)
                props.onGoComment(threads[i].id)
              }}
            />
          )}
        </span>
      ) : null}
      {!collapsed && (
        <IconButton
          icon={Icon.commentFile}
          label="Comment on this file as a whole"
          data-action="comment-file"
          onClick={() => openBox(card, file, { side: 'additions', lineNumber: 0 })}
        />
      )}
      {!collapsed && canExpand && (
        <IconButton
          icon={wholeFile ? Icon.changesOnly : Icon.wholeFile}
          label={wholeFile ? 'Show only the changes and their context' : 'Show every line of this file'}
          onClick={() => props.onWholeFile(!wholeFile)}
        />
      )}
    </div>
  )
  const named = props.headSlot && createPortal(head, props.headSlot)

  // too big to open unasked, or a lockfile: the page says so and offers it
  if (collapsed) {
    return (
      <div className="file is-collapsed" id={`file-${file.name}`}>
        {named}
        <div className="file-held">
          <strong>{isLockfile(file.name) ? 'This is a lockfile' : 'This is a large change'}</strong>
          <p>{changedLines.toLocaleString()} changed lines, not shown to keep the review fast.</p>
          {/* what was started here is kept: say so, or it reads as thrown away */}
          {boxes.length > 0 && <p>A comment you started here is kept.</p>}
          <button type="button" onClick={props.onExpand}>Show it anyway <kbd>x</kbd></button>
        </div>
      </div>
    )
  }

  return (
    <div
      className="file"
      id={`file-${file.name}`}
      data-whole={wholeFile || undefined}
      onContextMenu={(e) => {
        const at = tokenHere(e)
        if (!at) return // not over a symbol: leave the browser's own menu alone
        e.preventDefault()
        props.onTokenMenu({ ...at, x: e.clientX, y: e.clientY })
      }}
    >
      {named}
      {(fileThreads.length > 0 || fileBoxes.length > 0 || unshown.length > 0) && (
        <div className="file-notes">
          {unshown.length > 0 && (
            <button type="button" className="file-unshown" onClick={() => props.onGoComment((unshown.find((c) => c.status !== 'resolved') ?? unshown[0]).id)}>
              <Icon.comment size={14} aria-hidden="true" />
              {unshown.length === 1 ? '1 comment sits' : `${unshown.length} comments sit`} on lines not shown here
              <span className="linkish">Show</span>
            </button>
          )}
          {fileThreads.map((c) => (
            <Thread key={c.id} comment={c} current={c.id === props.currentComment} onUpdate={props.onUpdate} onReply={props.onReply} onDelete={props.onDelete} />
          ))}
          {fileBoxes.map((b) => (
            <CommentBox
              key={b.id}
              draftKey={draftOf(card, b.id)}
              heading={`Comment on ${file.name}`}
              placeholder="Comment on the whole file…"
              submitLabel="Comment"
              onSubmit={(body) => {
                // on the lines it was opened on, so the thread says which code it was about
                const { side, lineNumber, startLine, lineContent, context } = kept.find((k) => k.id === b.id) ?? b
                return sendBox(card, b.id, props.onAdd({ filePath: file.name, side, lineNumber, startLine, lineContent, context, body }))
              }}
              onCancel={() => closeBox(card, b.id)}
            />
          ))}
        </div>
      )}
      {file.hunks.length === 0 ? (
        <NoText file={file} commit={props.view} bytes={props.largeBytes} onOpen={props.onOpenWhole} />
      ) : (
      <div
        ref={host}
        // pressing starts a selection or a click: a hover card open from before is in the way of both
        onPointerDown={props.onTokenLeave}
      >
        <FileDiff<Anno>
          fileDiff={file}
          options={options}
          metrics={METRICS}
          selectedLines={selection}
          lineAnnotations={annotations}
          renderGutterUtility={(getHoveredLine) => (
            <button
              className="gutter-add"
              title="Comment on this line · drag down or shift-click another line's button to cover several · Esc cancels · or press c"
              aria-label="Comment on this line"
              onPointerDown={(e) => {
                const l = getHoveredLine()
                if (!l || e.button !== 0) return
                e.preventDefault()
                e.currentTarget.setPointerCapture(e.pointerId)
                drag.current = { side: l.side, from: l.lineNumber, to: l.lineNumber }
                if (e.shiftKey && anchor.current?.side === l.side) drag.current.from = anchor.current.line
                setSelection({ start: drag.current.from, end: drag.current.to })
              }}
              onPointerMove={(e) => {
                const d = drag.current
                if (!d) return
                const line = lineAt(host.current, e.clientY, d.side)
                if (line == null || line === d.to) return
                d.to = line
                setSelection({ start: Math.min(d.from, d.to), end: Math.max(d.from, d.to) })
              }}
              onPointerUp={() => {
                const d = drag.current
                drag.current = null
                if (!d) return
                const lo = Math.min(d.from, d.to)
                const hi = Math.max(d.from, d.to)
                anchor.current = { side: d.side, line: hi }
                comment(lo === hi ? { side: d.side, lineNumber: hi } : { side: d.side, lineNumber: hi, startLine: lo })
              }}
            >
              <Icon.comment size={14} weight="bold" aria-hidden="true" />
            </button>
          )}
          renderAnnotation={(a) => {
            const m = a.metadata
            if ('box' in m) {
              const { box } = m
              return (
                <CommentBox
                  key={box.id}
                  draftKey={draftOf(card, box.id)}
                  heading={`Comment on ${where(box)}`}
                  placeholder="What should change here?"
                  submitLabel="Comment"
                  onSubmit={(body) => {
                    dropRange()
                    return sendBox(card, box.id, props.onAdd({
                      filePath: file.name,
                      side: box.side,
                      lineNumber: box.lineNumber,
                      startLine: box.startLine,
                      // the code it was written about, even if that has been rewritten since
                      ...(box.context ? { lineContent: box.lineContent, context: box.context } : quoteOf(file, box)),
                      body,
                    }))
                  }}
                  // Cancelling drops the range too: the box opened straight out
                  // of the drag, so one Escape should undo the whole gesture.
                  onCancel={() => {
                    closeBox(card, box.id)
                    dropRange()
                  }}
                />
              )
            }
            if ('hunk' in m) {
              return (
                <div className="hunk-viewed">
                  <button
                    type="button"
                    className={`hunk-tick${ticked.has(m.hunk) ? ' good' : ''}`}
                    aria-pressed={ticked.has(m.hunk)}
                    aria-label={`Hunk ${m.nth} of ${spans.length} in ${file.name} viewed`}
                    title={ticked.has(m.hunk) ? 'Viewed. Click to take the tick away' : 'Mark this hunk viewed and dim it  (h)'}
                    onClick={() => props.onToggleHunk(m.hunk)}
                  >
                    <Icon.check size={12} weight="bold" aria-hidden="true" />
                    {ticked.has(m.hunk) ? 'Hunk viewed' : 'Mark hunk viewed'}
                  </button>
                  <span className="hunk-of">{m.nth} of {spans.length}</span>
                </div>
              )
            }
            if ('diag' in m) {
              return (
                <div className={`diag ${m.diag.severity}`}>
                  <Icon.warning size={14} aria-hidden="true" />
                  <span><b>{m.diag.severity === 'error' ? 'TS error' : 'TS warning'} {m.diag.code}</b> {m.diag.message}</span>
                </div>
              )
            }
            // keyed: the renderer keys these by position, and a thread must not take over another's open box
            return <Thread key={m.id} comment={m} current={m.id === props.currentComment} onUpdate={props.onUpdate} onReply={props.onReply} onDelete={props.onDelete} />
          }}
        />
      </div>
      )}
      {selection && selBox && !boxes.length && selection.start !== selection.end && (
        <button
          className="range-comment"
          style={{ left: selBox.x, top: selBox.y }}
          onClick={() => {
            const lo = Math.min(selection.start, selection.end)
            const hi = Math.max(selection.start, selection.end)
            comment({ side: selection.endSide ?? selection.side ?? 'additions', lineNumber: hi, startLine: lo })
          }}
        >
          <Icon.comment size={14} aria-hidden="true" />
          Comment on lines {Math.min(selection.start, selection.end)}–{Math.max(selection.start, selection.end)}
        </button>
      )}
    </div>
  )
})
