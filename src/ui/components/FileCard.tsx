import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type MouseEvent as ReactMouseEvent } from 'react'
import { FileDiff } from '@pierre/diffs/react'
import type { AnnotationSide, DiffLineAnnotation, FileDiffMetadata, OnDiffLineClickProps, OnTokenEventProps, SelectedLineRange, VirtualFileMetrics } from '@pierre/diffs'
import type { Comment } from '../../types'
import type { DiffStyle } from '../App'
import type { Cursor } from '../hunkNav'
import { lang, type Diagnostic } from '../api'
import { Thread } from './Thread'
import { CommentBox } from './CommentBox'
import { CommentMenu } from './CommentMenu'
import { DIFF_CSS, THEME, type CodeTheme, type ThemeChoice } from './theme'
import { tokenAtPoint } from './tokenAtPoint'
import { DiffStat, IconButton, ProgressRing, StatusBadge } from './ui'
import { Icon } from '../icons'
import { LINE_ROW, lineOf, rowSelector } from '../diffDom'
import { diffStat } from '../diffStat'
import { hunkSpans, viewedHunks } from '../viewed'
import { MATCH_HIGHLIGHT } from '../selectionMatches'
import { FIND_CURRENT, FIND_HIGHLIGHT } from './FindBar'
import { diagsByPath } from './Ruler'

type Pending = { side: AnnotationSide; lineNumber: number; startLine?: number }
type Anno = Comment | { pending: Pending } | { diag: Diagnostic } | { hunk: string; nth: number }

export interface SymbolHandlers {
  onTokenClick: (path: string, line: number, col: number, symbol: string, e: MouseEvent) => void
  onTokenEnter: (path: string, line: number, col: number, el: HTMLElement) => void
  onTokenLeave: () => void
  onTokenMenu: (at: { path: string; line: number; col: number; symbol: string; x: number; y: number }) => void
}

interface Props extends SymbolHandlers {
  file: FileDiffMetadata
  /** extensions the server can type-check */
  languages: string[]
  /** whether to show type errors at all */
  diagnostics: boolean
  diffStyle: DiffStyle
  /** light / dark / follow the OS, chosen in the sidebar */
  themeType: ThemeChoice
  /** syntax colours for each appearance mode, chosen in Settings */
  codeTheme: CodeTheme
  /** a fold-everything request; the nonce re-fires it when the state repeats */
  foldAll: { folded: boolean; nonce: number } | null
  /** fold or unfold this one file; the nonce re-fires it */
  toggleFold: { nonce: number } | null
  viewed: boolean
  /** viewed once, but the file has changed since — so the tick is gone */
  changedSinceViewed: boolean
  collapsed: boolean
  changedLines: number
  onExpand: () => void
  onToggleViewed: () => void
  /** keys of the hunks ticked off in this file; see hunkSpans */
  hunksViewed: readonly string[]
  onToggleHunk: (key: string) => void
  comments: Comment[]
  /** a keyboard request to comment at this cursor; the nonce re-triggers a repeat */
  commentAt: { at: Cursor; nonce: number } | null
  /** a request to open this file, sent when a jump lands in a folded one */
  /** `whole` also shows every line, for a find match in an unchanged run */
  reveal: { nonce: number; whole?: boolean } | null
  /** the comment the review is parked on, wherever it lives */
  currentComment: string | null
  /** ask the review to go to one comment: it unfolds, scrolls and marks it */
  onGoComment: (id: string) => void
  onAdd: (c: { filePath: string; side: AnnotationSide; lineNumber: number; startLine?: number; lineContent: string; body: string }) => void
  onUpdate: (id: string, fields: { body?: string; status?: Comment['status'] }) => void
  onReply: (id: string, body: string) => void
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
  let best: { line: number; distance: number } | null = null
  for (const row of sr.querySelectorAll<HTMLElement>(LINE_ROW)) {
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

/** Text of one line by side+number, so exports carry the code being discussed. */
function oneLine(file: FileDiffMetadata, side: AnnotationSide, n: number): string {
  // Stored lines keep their trailing newline; strip it or joining a range
  // leaves a blank line between every quoted line.
  const lines = (side === 'additions' ? file.additionLines : file.deletionLines).map((l) => l?.replace(/\r?\n$/, ''))
  if (!file.isPartial) return lines[n - 1] ?? ''
  for (const h of file.hunks) {
    const start = side === 'additions' ? h.additionStart : h.deletionStart
    const count = side === 'additions' ? h.additionCount : h.deletionCount
    const idx = side === 'additions' ? h.additionLineIndex : h.deletionLineIndex
    if (n >= start && n < start + count) return lines[idx + (n - start)] ?? ''
  }
  return ''
}

/** Every line a comment covers, so a range comment quotes the whole passage. */
function lineContent(file: FileDiffMetadata, side: AnnotationSide, from: number, to: number): string {
  const out: string[] = []
  for (let n = from; n <= to; n++) out.push(oneLine(file, side, n))
  return out.join('\n')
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
  /* the sizes METRICS below describes: the card's own header sits above the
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

/** controls inside the header do their own thing; a click anywhere else on it opens or folds the card */
const HEAD_CONTROLS = 'button, a, input, label, [role="button"], [role="menu"], .comment-nav'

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
  const { file, languages, diagnostics: showDiags, diffStyle, viewed, collapsed, changedLines, comments, commentAt } = props
  const [pending, setPending] = useState<Pending | null>(null)
  // a comment on the whole file, written in a box at the top of the card
  const [fileDraft, setFileDraft] = useState(false)
  const [selection, setSelection] = useState<SelectedLineRange | null>(null)
  const [selBox, setSelBox] = useState<{ x: number; y: number } | null>(null)
  // Reading a whole file beats clicking every "N unmodified lines" separator.
  const [wholeFile, setWholeFile] = useState(false)
  // Folded to one line. Marking a file viewed folds it, but the two are
  // separate: a viewed file can be opened again and stays viewed.
  const [folded, setFolded] = useState(viewed)
  useEffect(() => setFolded(viewed), [viewed])
  // Fold/unfold every file at once. Keyed on the nonce, not the boolean, so
  // "collapse all" still reaches a file the reviewer opened by hand since.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { if (props.foldAll) setFolded(props.foldAll.folded) }, [props.foldAll?.nonce])
  // a card collapsed for its size opens the way a click on it does
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!props.toggleFold) return
    if (folded || collapsed) {
      setFolded(false)
      if (collapsed) props.onExpand()
    } else setFolded(true)
  }, [props.toggleFold?.nonce])
  // The renderer reports tokens on hover but not on right-click, so remember the
  // last one: the context menu opens where the pointer already is.
  const host = useRef<HTMLDivElement>(null)
  const hovered = useRef<{ line: number; col: number; symbol: string } | null>(null)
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
      setSelection(null)
      setSelBox(null)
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
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null)
  const stepComment = (d: 1 | -1) => {
    if (!threads.length) return
    const i = at < 0 ? (d === 1 ? 0 : threads.length - 1) : (at + d + threads.length) % threads.length
    props.onGoComment(threads[i].id)
  }

  // Jumping to a comment in a folded file has to open the file, or the jump
  // lands on a one-line summary and the reviewer has to click to read anything.
  // A jump also closes the picker: leaving it open over content that has just
  // scrolled away makes it point at the wrong thing.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!props.reveal) return
    setFolded(false)
    setMenu(null)
    if (props.reveal.whole) setWholeFile(true)
  }, [props.reveal?.nonce])

  // Open a comment box where the keyboard cursor is, so commenting needs no mouse.
  useEffect(() => {
    if (commentAt) setPending(fromSelection(commentAt.at.side, commentAt.at.line))
  }, [commentAt?.nonce])

  /**
   * A comment covers the selected lines when there is a selection, the way a
   * GitLab or GitHub range comment does. Selecting is dragging or shift-clicking
   * line numbers; with no selection it is just the one line.
   */
  function fromSelection(side: AnnotationSide, line: number, extend = false): Pending {
    // Shift-clicking the button extends from the last one pressed.
    if (extend && anchor.current && anchor.current.side === side && anchor.current.line !== line) {
      const lo = Math.min(anchor.current.line, line)
      const hi = Math.max(anchor.current.line, line)
      return { side, lineNumber: hi, startLine: lo }
    }
    if (!selection) return { side, lineNumber: line }
    const lo = Math.min(selection.start, selection.end)
    const hi = Math.max(selection.start, selection.end)
    // Only treat it as a range when the clicked line belongs to the selection.
    if (line < lo || line > hi || lo === hi) return { side, lineNumber: line }
    return { side, lineNumber: hi, startLine: lo }
  }

  const onLineClick = useEvent((l: OnDiffLineClickProps) =>
    props.onCursor({ path: file.name, side: l.annotationSide, line: l.lineNumber }))

  // Releasing a drag that covered several lines opens the comment there and
  // then: pressing in the gutter and dragging is the gesture people arrive
  // expecting, and it should finish the job.
  const onLineSelectionEnd = useEvent((range: SelectedLineRange | null) => {
    // Release after an Escape: swallow the range and take the cancel off.
    if (cancelled.current) return void (cancelled.current = false)
    if (!range || range.start === range.end) return
    const lo = Math.min(range.start, range.end)
    const hi = Math.max(range.start, range.end)
    anchor.current = { side: 'additions', line: hi }
    setPending({ side: 'additions', lineNumber: hi, startLine: lo })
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

  const onTokenClick = useEvent((p: OnTokenEventProps<'diff'>, e: MouseEvent) => {
    if (p.side !== 'additions') return
    const at = tokenAtPoint(host.current, e.clientX, e.clientY)
    props.onTokenClick(file.name, at?.line ?? p.lineNumber, at?.col ?? p.lineCharStart, at?.symbol ?? p.tokenText, e)
  })

  const onTokenEnter = useEvent((p: OnTokenEventProps<'diff'>, e: MouseEvent) => {
    // no hover card mid-drag: it lands under the pointer and the selection runs onto it
    if (p.side !== 'additions' || e.buttons) return
    const at = tokenAtPoint(host.current, e.clientX, e.clientY)
    hovered.current = { line: at?.line ?? p.lineNumber, col: at?.col ?? p.lineCharStart, symbol: at?.symbol ?? p.tokenText }
    props.onTokenEnter(file.name, hovered.current.line, hovered.current.col, p.tokenElement)
  })

  const onTokenLeave = useEvent(() => {
    hovered.current = null
    props.onTokenLeave()
  })

  // One options object for as long as the settings hold. The renderer treats
  // any change here as "re-render the whole file", so rebuilding it per render
  // repainted every diff on every selection step — which is what made a range
  // drag flash instead of grow.
  const options = useMemo(() => ({
    ...THEME,
    theme: props.codeTheme,
    diffStyle,
    // the card draws its own header, sticky in its own CSS: one header for an
    // open, folded or collapsed card alike, with the file's own comments under
    // it rather than above it, where a header inside the renderer forced them.
    disableFileHeader: true,
    expansionLineCount: 20,
    expandUnchanged: wholeFile,
    enableGutterUtility: true,
    // Drag or shift-click line numbers to select a range, then comment on all
    // of it — the way a GitLab or GitHub range comment works.
    enableLineSelection: true,
    themeType: props.themeType,
    unsafeCSS: UNSAFE_CSS,
    onLineClick,
    onLineSelectionEnd,
    onLineSelectionChange,
    onLineSelected,
    onTokenClick,
    onTokenEnter,
    onTokenLeave,
  }), [props.codeTheme, props.themeType, diffStyle, wholeFile,
       onLineClick, onLineSelectionEnd, onLineSelectionChange, onLineSelected, onTokenClick, onTokenEnter, onTokenLeave])

  const inDiff = useMemo(() => {
    const shown = newSideLines(file)
    return diags.filter((d) => shown.has(d.line))
  }, [file, diags])
  const errors = inDiff.filter((d) => d.severity === 'error').length
  useEffect(() => {
    diagsByPath.set(file.name, inDiff)
    return () => void diagsByPath.delete(file.name)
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
    const noted = comments.filter((c) => c.lineNumber > 0 && c.status !== 'resolved').flatMap((c) =>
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
    ...(pending ? [{ side: pending.side, lineNumber: pending.lineNumber, metadata: { pending } as Anno }] : []),
    // the tick closes its hunk, under the last row; whether it is ticked is read
    // when it is drawn, so ticking one does not rebuild the rows
    // split view reads left to right, so there the tick goes under the old side
    // when the hunk has one: under the new side it sat alone in the right column
    ...spans.map((s, i) => {
      const left = diffStyle === 'split' && s.deletions.to >= s.deletions.from
      const at = left ? { side: 'deletions' as const, line: s.deletions.to } : s.anchor
      return { side: at.side, lineNumber: at.line, metadata: { hunk: s.key, nth: i + 1 } as Anno }
    }),
  ] as DiffLineAnnotation<Anno>[], [comments, inDiff, pending, spans, diffStyle])

  // Only offered once the whole-file diff has loaded; a hunk-only diff has no
  // unchanged lines to show.
  const canExpand = !file.isPartial && file.type !== 'deleted'

  const stat = useMemo(() => diffStat(file), [file])

  // clicking a closed card's header opens it again, whatever closed it: folded
  // first, then the size guard, one step a click, as the one-line row did.
  const closed = collapsed || folded
  const toggleOpen = () => {
    if (!closed) setFolded(true)
    else if (folded) setFolded(false)
    else props.onExpand()
  }
  // a click on the header's empty space opens or folds the card, like clicking
  // a GitLab file header; a drag that selected part of the path to copy it is
  // not a click on the header
  const onHeadClick = (e: ReactMouseEvent) => {
    if ((e.target as Element).closest(HEAD_CONTROLS)) return
    if (window.getSelection()?.toString()) return
    toggleOpen()
  }

  const [copied, setCopied] = useState(false)
  useEffect(() => {
    if (!copied) return
    const t = setTimeout(() => setCopied(false), 1200)
    return () => clearTimeout(t)
  }, [copied])

  // the directory reads as context and the file name as the subject
  const slash = file.name.lastIndexOf('/') + 1

  // one header for every state of the card: open, folded once viewed, or
  // collapsed for its size. Only the caret and the actions that need the code
  // on screen change between them.
  const head = (
    <div
      className={`file-head${closed ? ' is-closed' : ''}${viewed ? ' is-viewed' : ''}${menu ? ' has-menu' : ''}`}
      onClick={onHeadClick}
      title={closed ? 'Click to expand' : undefined}
    >
      <IconButton
        className="file-fold"
        icon={closed ? Icon.caretRight : Icon.caretDown}
        size={14}
        label={closed ? 'Expand file  (x)' : 'Collapse file  (x)'}
        aria-expanded={!closed}
        onClick={toggleOpen}
      />
      <StatusBadge type={file.type} />
      <span className="file-path mono" title={file.prevName ? `${file.prevName} → ${file.name}` : file.name}>
        {file.prevName && (
          <>
            <span className="file-prev"><bdi>{file.prevName}</bdi></span>
            <Icon.arrowRight size={12} className="file-rename" aria-label="renamed to" />
          </>
        )}
        {slash > 0 && <span className="file-dir"><bdi>{file.name.slice(0, slash)}</bdi></span>}
        <span className="file-base">{file.name.slice(slash)}</span>
      </span>
      <IconButton
        className="file-copy sm"
        icon={copied ? Icon.check : Icon.copy}
        size={14}
        label={copied ? 'Copied' : 'Copy path'}
        onClick={() => void navigator.clipboard?.writeText(file.name).then(() => setCopied(true), () => {})}
      />
      <span className="file-gap" />
      {collapsed && !folded && (
        <>
          <span className="file-note">{changedLines.toLocaleString()} changed lines, collapsed to keep the review fast</span>
          <button type="button" className="file-show" onClick={props.onExpand}>Show anyway</button>
        </>
      )}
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
      {/* how big a change is, is half of deciding whether to open it */}
      <DiffStat add={stat.add} del={stat.del} blocks />
      <span className="file-sep" aria-hidden="true" />
      {!closed && (
        <IconButton
          icon={Icon.commentFile}
          label="Comment on this file as a whole"
          data-action="comment-file"
          onClick={() => setFileDraft(true)}
        />
      )}
      {!closed && canExpand && (
        <IconButton
          icon={wholeFile ? Icon.changesOnly : Icon.wholeFile}
          label={wholeFile ? 'Show only the changes and their context' : 'Show every line of this file'}
          onClick={() => setWholeFile((v) => !v)}
        />
      )}
      <button
        type="button"
        className={`file-viewed${viewed ? ' good' : ''}`}
        aria-pressed={viewed}
        aria-label={`Mark ${file.name} viewed  (v)`}
        title={viewed ? 'Viewed. Click to take the tick away  (v)' : 'Mark this file viewed  (v)'}
        onClick={props.onToggleViewed}
      >
        {viewed ? <Icon.viewed size={15} weight="fill" aria-hidden="true" /> : <span className="viewed-box" aria-hidden="true" />}
        <span className="viewed-word">Viewed</span>
      </button>
    </div>
  )

  if (closed) {
    return (
      <div className={`file ${collapsed ? 'is-collapsed' : 'is-folded'}`} id={`file-${file.name}`}>
        {head}
      </div>
    )
  }

  return (
    <div
      className="file"
      id={`file-${file.name}`}
      data-whole={wholeFile || undefined}
      onContextMenu={(e) => {
        const at = tokenAtPoint(host.current, e.clientX, e.clientY)
        if (!at) return // not over a symbol: leave the browser's own menu alone
        e.preventDefault()
        props.onTokenMenu({ path: file.name, line: at.line, col: at.col, symbol: at.symbol, x: e.clientX, y: e.clientY })
      }}
    >
      {head}
      {(fileThreads.length > 0 || fileDraft) && (
        <div className="file-notes">
          {fileThreads.map((c) => (
            <Thread key={c.id} comment={c} onUpdate={props.onUpdate} onReply={props.onReply} onDelete={props.onDelete} />
          ))}
          {fileDraft && (
            <CommentBox
              heading={`Comment on ${file.name}`}
              placeholder="Comment on the whole file…"
              submitLabel="Comment"
              onSubmit={(body) => {
                props.onAdd({ filePath: file.name, side: 'additions', lineNumber: 0, lineContent: '', body })
                setFileDraft(false)
              }}
              onCancel={() => setFileDraft(false)}
            />
          )}
        </div>
      )}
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
                setPending(lo === hi ? { side: d.side, lineNumber: hi } : { side: d.side, lineNumber: hi, startLine: lo })
              }}
            >
              <Icon.comment size={14} weight="bold" aria-hidden="true" />
            </button>
          )}
          renderAnnotation={(a) => {
            const m = a.metadata
            if ('pending' in m) {
              const pen = m.pending
              const span = pen.startLine ? `lines ${pen.startLine}–${pen.lineNumber}` : `line ${pen.lineNumber}`
              return (
                <CommentBox
                  heading={`Comment on ${span}`}
                  placeholder="What should change here?"
                  submitLabel="Comment"
                  onSubmit={(body) => {
                    props.onAdd({
                      filePath: file.name,
                      side: pen.side,
                      lineNumber: pen.lineNumber,
                      startLine: pen.startLine,
                      lineContent: lineContent(file, pen.side, pen.startLine ?? pen.lineNumber, pen.lineNumber),
                      body,
                    })
                    setPending(null)
                    setSelection(null)
                    anchor.current = null
                  }}
                  // Cancelling drops the range too: the box opened straight out
                  // of the drag, so one Escape should undo the whole gesture.
                  onCancel={() => {
                    setPending(null)
                    setSelection(null)
                    setSelBox(null)
                    anchor.current = null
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
                    title={ticked.has(m.hunk) ? 'Viewed. Click to take the tick away  (h)' : 'Mark this hunk viewed and dim it  (h)'}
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
            return <Thread comment={m} onUpdate={props.onUpdate} onReply={props.onReply} onDelete={props.onDelete} />
          }}
        />
      </div>
      {selection && selBox && !pending && selection.start !== selection.end && (
        <button
          className="range-comment"
          style={{ left: selBox.x, top: selBox.y }}
          onClick={() => {
            const lo = Math.min(selection.start, selection.end)
            const hi = Math.max(selection.start, selection.end)
            setPending({ side: 'additions', lineNumber: hi, startLine: lo })
          }}
        >
          <Icon.comment size={14} aria-hidden="true" />
          Comment on lines {Math.min(selection.start, selection.end)}–{Math.max(selection.start, selection.end)}
        </button>
      )}
    </div>
  )
})
