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
  // The renderer reports tokens on hover but not on right-click, so remember the
  // last one: the context menu opens where the pointer already is.
  const host = useRef<HTMLDivElement>(null)
  const hovered = useRef<{ line: number; col: number; symbol: string } | null>(null)
  // Where the last comment button was pressed, so shift-clicking a second one
  // covers everything between. Selecting line numbers works too, but it is a
  // gesture nobody discovers; this one is on the control you already clicked.
  const anchor = useRef<{ side: AnnotationSide; line: number } | null>(null)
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

  const header = (
    <span className="row">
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

  if (viewed || collapsed) {
    return (
      <div className={`file ${viewed ? 'is-viewed' : 'is-collapsed'}`} id={`file-${file.name}`}>
        <div className="file-collapsed">
          <span className="mono">{file.name}</span>
          {collapsed && !viewed ? (
            <span className="row">
              <span className="dim">{changedLines.toLocaleString()} changed lines — collapsed to keep the review fast</span>
              <button onClick={props.onExpand}>Show anyway</button>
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
        const at = hovered.current
        if (!at) return // not over a symbol: leave the browser's own menu alone
        e.preventDefault()
        props.onTokenMenu({ path: file.name, ...at, x: e.clientX, y: e.clientY })
      }}
    >
      <div ref={host}>
        <FileDiff<Anno>
          fileDiff={file}
          options={{
            ...THEME,
            diffStyle,
            stickyHeader: true,
            expansionLineCount: 20,
            enableGutterUtility: true,
            // Drag or shift-click line numbers to select a range, then comment
            // on all of it — the way a GitLab or GitHub range comment works.
            enableLineSelection: true,
            onLineClick: (l) => props.onCursor({ path: file.name, side: l.annotationSide, line: l.lineNumber }),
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
            onTokenClick: (p, e) => p.side === 'additions' && props.onTokenClick(file.name, p.lineNumber, p.lineCharStart, p.tokenText, e),
            onTokenEnter: (p) => {
              if (p.side !== 'additions') return
              hovered.current = { line: p.lineNumber, col: p.lineCharStart, symbol: p.tokenText }
              props.onTokenEnter(file.name, p.lineNumber, p.lineCharStart, p.tokenElement)
            },
            onTokenLeave: () => {
              hovered.current = null
              props.onTokenLeave()
            },
          }}
          lineAnnotations={annotations}
          renderHeaderMetadata={() => header}
          renderGutterUtility={(getHoveredLine) => (
            <button
              className="gutter-add"
              title="Comment on this line · shift-click another to cover a range · or press c"
              aria-label="Comment on this line"
              onClick={(e) => {
                const l = getHoveredLine()
                if (!l) return
                const next = fromSelection(l.side, l.lineNumber, e.shiftKey)
                if (!e.shiftKey) anchor.current = { side: l.side, line: l.lineNumber }
                setPending(next)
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
