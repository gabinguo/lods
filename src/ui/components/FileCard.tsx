import { memo, useEffect, useState } from 'react'
import { FileDiff } from '@pierre/diffs/react'
import type { AnnotationSide, DiffLineAnnotation, FileDiffMetadata } from '@pierre/diffs'
import type { Comment } from '../../types'
import type { DiffStyle } from '../App'
import type { Cursor } from '../hunkNav'
import { lang, type Diagnostic } from '../api'
import { Thread } from './Thread'
import { CommentBox } from './CommentBox'
import { THEME } from './theme'

type Pending = { side: AnnotationSide; lineNumber: number }
type Anno = Comment | { pending: Pending } | { diag: Diagnostic }

export interface SymbolHandlers {
  onTokenClick: (path: string, line: number, col: number, symbol: string, e: MouseEvent) => void
  onTokenEnter: (path: string, line: number, col: number, el: HTMLElement) => void
  onTokenLeave: () => void
}

interface Props extends SymbolHandlers {
  file: FileDiffMetadata
  languages: string[]
  diffStyle: DiffStyle
  viewed: boolean
  collapsed: boolean
  changedLines: number
  onExpand: () => void
  onToggleViewed: () => void
  comments: Comment[]
  /** a keyboard request to comment at this cursor; the nonce re-triggers a repeat */
  commentAt: { at: Cursor; nonce: number } | null
  onAdd: (c: { filePath: string; side: AnnotationSide; lineNumber: number; lineContent: string; body: string }) => void
  onUpdate: (id: string, fields: { body?: string; status?: Comment['status'] }) => void
  onReply: (id: string, body: string) => void
  onDelete: (id: string) => void
  onCursor: (c: Cursor) => void
}

/** Text of a line by side+number, so exports carry the code being discussed. */
function lineContent(file: FileDiffMetadata, side: AnnotationSide, n: number): string {
  const lines = side === 'additions' ? file.additionLines : file.deletionLines
  if (!file.isPartial) return lines[n - 1] ?? ''
  for (const h of file.hunks) {
    const start = side === 'additions' ? h.additionStart : h.deletionStart
    const count = side === 'additions' ? h.additionCount : h.deletionCount
    const idx = side === 'additions' ? h.additionLineIndex : h.deletionLineIndex
    if (n >= start && n < start + count) return lines[idx + (n - start)] ?? ''
  }
  return ''
}

function newSideLines(file: FileDiffMetadata): Set<number> {
  const s = new Set<number>()
  for (const h of file.hunks) for (let i = 0; i < h.additionCount; i++) s.add(h.additionStart + i)
  return s
}

export const FileCard = memo(function FileCard(props: Props) {
  const { file, languages, diffStyle, viewed, collapsed, changedLines, comments, commentAt } = props
  const [pending, setPending] = useState<Pending | null>(null)
  const [diags, setDiags] = useState<Diagnostic[]>([])

  useEffect(() => {
    const ext = file.name.slice(file.name.lastIndexOf('.'))
    if (!languages.includes(ext) || file.type === 'deleted' || collapsed) return
    lang.diagnostics(file.name).then(setDiags).catch(() => setDiags([]))
  }, [file.name, file.type, languages, collapsed])

  // Open a comment box where the keyboard cursor is, so commenting needs no mouse.
  useEffect(() => {
    if (commentAt) setPending({ side: commentAt.at.side, lineNumber: commentAt.at.line })
  }, [commentAt?.nonce])

  const shown = newSideLines(file)
  const inDiff = diags.filter((d) => shown.has(d.line))
  const errors = diags.filter((d) => d.severity === 'error').length

  const annotations = [
    ...comments.map((c) => ({ side: c.side, lineNumber: c.lineNumber, metadata: c as Anno })),
    ...inDiff.map((d) => ({ side: 'additions' as const, lineNumber: d.line, metadata: { diag: d } as Anno })),
    ...(pending ? [{ side: pending.side, lineNumber: pending.lineNumber, metadata: { pending } as Anno }] : []),
  ] as DiffLineAnnotation<Anno>[]

  const header = (
    <span className="row">
      {diags.length > 0 && (
        <span className={`diag-count ${errors ? 'err' : 'warn'}`} title={diags.map((d) => `L${d.line}: ${d.message}`).join('\n')}>
          {errors ? `${errors} type error${errors > 1 ? 's' : ''}` : `${diags.length} warning${diags.length > 1 ? 's' : ''}`}
          {inDiff.length < diags.length && <span className="dim"> ({diags.length - inDiff.length} outside diff)</span>}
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
    <div className="file" id={`file-${file.name}`}>
      <div>
        <FileDiff<Anno>
          fileDiff={file}
          options={{
            ...THEME,
            diffStyle,
            stickyHeader: true,
            expansionLineCount: 20,
            enableGutterUtility: true,
            onLineClick: (l) => props.onCursor({ path: file.name, side: l.annotationSide, line: l.lineNumber }),
            onTokenClick: (p, e) => p.side === 'additions' && props.onTokenClick(file.name, p.lineNumber, p.lineCharStart, p.tokenText, e),
            onTokenEnter: (p) => p.side === 'additions' && props.onTokenEnter(file.name, p.lineNumber, p.lineCharStart, p.tokenElement),
            onTokenLeave: props.onTokenLeave,
          }}
          lineAnnotations={annotations}
          renderHeaderMetadata={() => header}
          renderGutterUtility={(getHoveredLine) => (
            <button
              className="gutter-add"
              title="Comment on this line (or press c)"
              aria-label="Comment on this line"
              onClick={() => {
                const l = getHoveredLine()
                if (l) setPending({ side: l.side, lineNumber: l.lineNumber })
              }}
            >
              +
            </button>
          )}
          renderAnnotation={(a) => {
            const m = a.metadata
            if ('pending' in m) {
              const pen = m.pending
              return (
                <CommentBox
                  placeholder="Draft a comment… (⌘↵ to save, Esc to cancel)"
                  submitLabel="Add draft"
                  onSubmit={(body) => {
                    props.onAdd({
                      filePath: file.name,
                      side: pen.side,
                      lineNumber: pen.lineNumber,
                      lineContent: lineContent(file, pen.side, pen.lineNumber),
                      body,
                    })
                    setPending(null)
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
    </div>
  )
})
