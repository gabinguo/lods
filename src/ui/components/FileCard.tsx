import { memo, useEffect, useRef, useState } from 'react'
import { FileDiff } from '@pierre/diffs/react'
import type { AnnotationSide, DiffLineAnnotation, FileDiffMetadata, SelectedLineRange } from '@pierre/diffs'
import type { Comment } from '../../types'
import type { DiffStyle } from '../App'
import type { Cursor } from '../hunkNav'
import { lang, type Diagnostic } from '../api'
import { Thread } from './Thread'
import { CommentBox } from './CommentBox'
import { THEME } from './theme'
import { tokenAtPoint } from './tokenAtPoint'

type Pending = { side: AnnotationSide; lineNumber: number; startLine?: number }
type Anno = Comment | { pending: Pending } | { diag: Diagnostic }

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
  viewed: boolean
  collapsed: boolean
  changedLines: number
  onExpand: () => void
  onToggleViewed: () => void
  comments: Comment[]
  /** a keyboard request to comment at this cursor; the nonce re-triggers a repeat */
  commentAt: { at: Cursor; nonce: number } | null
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
  for (const row of sr.querySelectorAll<HTMLElement>('[data-line]')) {
    const type = row.dataset.lineType ?? ''
    // Context lines belong to both sides; changed lines only to their own.
    if (type.startsWith('change') && (type.includes('deletion') ? 'deletions' : 'additions') !== side) continue
    const n = Number(row.dataset.line)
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

function newSideLines(file: FileDiffMetadata): Set<number> {
  const s = new Set<number>()
  for (const h of file.hunks) for (let i = 0; i < h.additionCount; i++) s.add(h.additionStart + i)
  return s
}

export const FileCard = memo(function FileCard(props: Props) {
  const { file, languages, diagnostics: showDiags, diffStyle, viewed, collapsed, changedLines, comments, commentAt } = props
  const [pending, setPending] = useState<Pending | null>(null)
  const [selection, setSelection] = useState<SelectedLineRange | null>(null)
  const [selBox, setSelBox] = useState<{ x: number; y: number } | null>(null)
  // Reading a whole file beats clicking every "N unmodified lines" separator.
  const [wholeFile, setWholeFile] = useState(false)
  // Folded to one line. Marking a file viewed folds it, but the two are
  // separate: a viewed file can be opened again and stays viewed.
  const [folded, setFolded] = useState(viewed)
  useEffect(() => setFolded(viewed), [viewed])
  // The renderer reports tokens on hover but not on right-click, so remember the
  // last one: the context menu opens where the pointer already is.
  const host = useRef<HTMLDivElement>(null)
  const hovered = useRef<{ line: number; col: number; symbol: string } | null>(null)
  // Where the last comment button was pressed, so shift-clicking a second one
  // covers everything between. Selecting line numbers works too, but it is a
  // gesture nobody discovers; this one is on the control you already clicked.
  const anchor = useRef<{ side: AnnotationSide; line: number } | null>(null)
  const drag = useRef<{ side: AnnotationSide; from: number; to: number } | null>(null)
  const [diags, setDiags] = useState<Diagnostic[]>([])

  useEffect(() => {
    const ext = file.name.slice(file.name.lastIndexOf('.'))
    if (!showDiags || !languages.includes(ext) || file.type === 'deleted' || collapsed) return setDiags([])
    lang.diagnostics(file.name).then(setDiags).catch(() => setDiags([]))
  }, [file.name, file.type, languages, collapsed, showDiags])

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

  const shown = newSideLines(file)
  const inDiff = diags.filter((d) => shown.has(d.line))
  const errors = inDiff.filter((d) => d.severity === 'error').length

  const annotations = [
    ...comments.map((c) => ({ side: c.side, lineNumber: c.lineNumber, metadata: c as Anno })),
    ...inDiff.map((d) => ({ side: 'additions' as const, lineNumber: d.line, metadata: { diag: d } as Anno })),
    ...(pending ? [{ side: pending.side, lineNumber: pending.lineNumber, metadata: { pending } as Anno }] : []),
  ] as DiffLineAnnotation<Anno>[]

  // Only offered once the whole-file diff has loaded; a hunk-only diff has no
  // unchanged lines to show.
  const canExpand = !file.isPartial && file.type !== 'deleted'

  const header = (
    <span className="row">
      {canExpand && (
        <button
          className="expand-file"
          onClick={(e) => {
            e.stopPropagation()
            setWholeFile((v) => !v)
          }}
          title={wholeFile ? 'Show only the changes and their context' : 'Show every line of this file'}
        >
          {wholeFile ? 'Changes only' : 'Whole file'}
        </button>
      )}
      {inDiff.length > 0 && (
        <span className={`diag-count ${errors ? 'err' : 'warn'}`} title={inDiff.map((d) => `L${d.line}: ${d.message}`).join('\n')}>
          {errors ? `${errors} type error${errors > 1 ? 's' : ''}` : `${inDiff.length} warning${inDiff.length > 1 ? 's' : ''}`}
        </span>
      )}
      <label className="viewed" onClick={(e) => e.stopPropagation()}>
        <input type="checkbox" checked={viewed} onChange={props.onToggleViewed} /> viewed
      </label>
    </span>
  )

  if (collapsed || folded) {
    // Clicking the row opens the file again, whatever closed it.
    const open = () => (folded ? setFolded(false) : props.onExpand())
    return (
      <div className={`file ${collapsed ? 'is-collapsed' : 'is-folded'}`} id={`file-${file.name}`}>
        <div className="file-collapsed" onClick={open} title="Click to expand">
          <span className="mono">{file.name}</span>
          {collapsed && !folded ? (
            <span className="row">
              <span className="dim">{changedLines.toLocaleString()} changed lines — collapsed to keep the review fast</span>
              <button onClick={(e) => { e.stopPropagation(); props.onExpand() }}>Show anyway</button>
              {header}
            </span>
          ) : (
            header
          )}
        </div>
      </div>
    )
  }

  return (
    <div
      className="file"
      id={`file-${file.name}`}
      onContextMenu={(e) => {
        const at = tokenAtPoint(host.current, e.clientX, e.clientY)
        if (!at) return // not over a symbol: leave the browser's own menu alone
        e.preventDefault()
        props.onTokenMenu({ path: file.name, line: at.line, col: at.col, symbol: at.symbol, x: e.clientX, y: e.clientY })
      }}
    >
      <div
        ref={host}
        // The renderer owns the header, inside its shadow root; a click that
        // passed through it folds the card, like clicking a GitLab file header.
        onClick={(e) => {
          if (e.nativeEvent.composedPath().some((n) => n instanceof HTMLElement && n.hasAttribute('data-diffs-header'))) setFolded(true)
        }}
      >
        <FileDiff<Anno>
          fileDiff={file}
          options={{
            ...THEME,
            diffStyle,
            stickyHeader: true,
            expansionLineCount: 20,
            expandUnchanged: wholeFile,
            enableGutterUtility: true,
            // Drag or shift-click line numbers to select a range, then comment
            // on all of it — the way a GitLab or GitHub range comment works.
            enableLineSelection: true,
            // Selection is driven from here so dragging the comment button can
            // paint the range as it goes, not just when the pointer is released.
            controlledSelection: true,
            // The comment control ships pinned to the right of the gutter, where
            // it lands on top of the line numbers and is a poor drag target.
            // Move it to the empty left side of the gutter and give it the full
            // row height, so it can be hit and dragged without hiding anything.
            unsafeCSS: `
              [data-gutter-utility-slot] { justify-content: flex-start; left: 2px; right: auto; width: 1lh; }
              [data-utility-button] { margin-right: 0; width: 1lh; height: 1lh; }
              [data-diffs-header] { cursor: pointer; }
            `,
            onLineClick: (l) => props.onCursor({ path: file.name, side: l.annotationSide, line: l.lineNumber }),
            // Releasing a drag that covered several lines opens the comment
            // there and then: pressing in the gutter and dragging is the
            // gesture people arrive expecting, and it should finish the job.
            onLineSelectionEnd: (range) => {
              if (!range || range.start === range.end) return
              const lo = Math.min(range.start, range.end)
              const hi = Math.max(range.start, range.end)
              anchor.current = { side: 'additions', line: hi }
              setPending({ side: 'additions', lineNumber: hi, startLine: lo })
            },
            onLineSelected: (range) => {
              setSelection(range)
              // Anchor the range action to the last selected row, so it appears
              // where the pointer just finished rather than somewhere arbitrary.
              if (!range || range.start === range.end) return setSelBox(null)
              const sr = host.current?.querySelector('diffs-container')?.shadowRoot
              const row = sr?.querySelector<HTMLElement>(`[data-line="${Math.max(range.start, range.end)}"]`)
              const r = row?.getBoundingClientRect()
              setSelBox(r ? { x: r.right + 8, y: r.bottom } : null)
            },
            onTokenClick: (p, e) => {
              if (p.side !== 'additions') return
              const at = tokenAtPoint(host.current, e.clientX, e.clientY)
              props.onTokenClick(file.name, at?.line ?? p.lineNumber, at?.col ?? p.lineCharStart, at?.symbol ?? p.tokenText, e)
            },
            onTokenEnter: (p, e) => {
              if (p.side !== 'additions') return
              const at = tokenAtPoint(host.current, e.clientX, e.clientY)
              hovered.current = { line: at?.line ?? p.lineNumber, col: at?.col ?? p.lineCharStart, symbol: at?.symbol ?? p.tokenText }
              props.onTokenEnter(file.name, hovered.current.line, hovered.current.col, p.tokenElement)
            },
            onTokenLeave: () => {
              hovered.current = null
              props.onTokenLeave()
            },
          }}
          selectedLines={selection}
          lineAnnotations={annotations}
          renderHeaderMetadata={() => header}
          renderGutterUtility={(getHoveredLine) => (
            <button
              className="gutter-add"
              title="Comment on this line · drag down to cover several · or press c"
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
              +
            </button>
          )}
          renderAnnotation={(a) => {
            const m = a.metadata
            if ('pending' in m) {
              const pen = m.pending
              const span = pen.startLine ? `lines ${pen.startLine}–${pen.lineNumber}` : `line ${pen.lineNumber}`
              return (
                <CommentBox
                  heading={pen.startLine ? `Commenting on ${span}` : `Commenting on ${span} · shift-click another + to extend`}
                  placeholder="Draft a comment… (⌘↵ to save, Esc to cancel)"
                  submitLabel="Add draft"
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
                  onCancel={() => setPending(null)}
                />
              )
            }
            if ('diag' in m) {
              return (
                <div className={`diag ${m.diag.severity}`}>
                  <b>{m.diag.severity === 'error' ? 'TS error' : 'TS warning'} {m.diag.code}</b> {m.diag.message}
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
          Comment on lines {Math.min(selection.start, selection.end)}–{Math.max(selection.start, selection.end)}
        </button>
      )}
    </div>
  )
})
