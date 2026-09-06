import { memo, useEffect, useState } from 'react'
import { FileDiff } from '@pierre/diffs/react'
import type { AnnotationSide, DiffLineAnnotation, FileDiffMetadata } from '@pierre/diffs'
import type { Comment } from '../../types'
import type { DiffStyle } from '../App'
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
  /** extensions the server can type-check */
  languages: string[]
  diffStyle: DiffStyle
  viewed: boolean
  onToggleViewed: () => void
  comments: Comment[]
  onAdd: (c: { filePath: string; side: AnnotationSide; lineNumber: number; lineContent: string; body: string }) => void
  onUpdate: (id: string, fields: { body?: string; status?: Comment['status'] }) => void
  onReply: (id: string, body: string) => void
  onDelete: (id: string) => void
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

/** New-side line numbers that appear in the diff (only those can carry an annotation). */
function newSideLines(file: FileDiffMetadata): Set<number> {
  const s = new Set<number>()
  for (const h of file.hunks) for (let i = 0; i < h.additionCount; i++) s.add(h.additionStart + i)
  return s
}

export const FileCard = memo(function FileCard({ file, languages, diffStyle, viewed, onToggleViewed, comments, onAdd, onUpdate, onReply, onDelete, onTokenClick, onTokenEnter, onTokenLeave }: Props) {
  const [pending, setPending] = useState<Pending | null>(null)
  const [diags, setDiags] = useState<Diagnostic[]>([])

  // Type-check the new version of changed TS/JS files; deleted files have no new version.
  useEffect(() => {
    const ext = file.name.slice(file.name.lastIndexOf('.'))
    if (!languages.includes(ext) || file.type === 'deleted') return
    lang.diagnostics(file.name).then(setDiags).catch(() => setDiags([]))
  }, [file.name, file.type, languages])

  const shown = newSideLines(file)
  const inDiff = diags.filter((d) => shown.has(d.line))

  const annotations = [
    ...comments.map((c) => ({ side: c.side, lineNumber: c.lineNumber, metadata: c as Anno })),
    ...inDiff.map((d) => ({ side: 'additions' as const, lineNumber: d.line, metadata: { diag: d } as Anno })),
    ...(pending ? [{ side: pending.side, lineNumber: pending.lineNumber, metadata: { pending } as Anno }] : []),
  ] as DiffLineAnnotation<Anno>[]

  const errors = diags.filter((d) => d.severity === 'error').length
  const header = (
    <span className="row">
      {diags.length > 0 && (
        <span className={`diag-count ${errors ? 'err' : 'warn'}`} title={diags.map((d) => `L${d.line}: ${d.message}`).join('\n')}>
          {errors ? `${errors} type error${errors > 1 ? 's' : ''}` : `${diags.length} warning${diags.length > 1 ? 's' : ''}`}
          {inDiff.length < diags.length && <span className="dim"> ({diags.length - inDiff.length} outside diff)</span>}
        </span>
      )}
      <label className="viewed" onClick={(e) => e.stopPropagation()}>
        <input type="checkbox" checked={viewed} onChange={onToggleViewed} /> viewed
      </label>
    </span>
  )

  return (
    <div className={`file ${viewed ? 'is-viewed' : ''}`} id={`file-${file.name}`}>
      {viewed ? (
        <div className="file-collapsed">
          <span className="mono">{file.name}</span>
          {header}
        </div>
      ) : (
        <FileDiff<Anno>
          fileDiff={file}
          options={{
            ...THEME,
            diffStyle,
            stickyHeader: true,
            expansionLineCount: 20,
            enableGutterUtility: true,
            // Symbol navigation only makes sense on the new side: that's what exists in the worktree.
            onTokenClick: (p, e) => p.side === 'additions' && onTokenClick(file.name, p.lineNumber, p.lineCharStart, p.tokenText, e),
            onTokenEnter: (p) => p.side === 'additions' && onTokenEnter(file.name, p.lineNumber, p.lineCharStart, p.tokenElement),
            onTokenLeave,
          }}
          lineAnnotations={annotations}
          renderHeaderMetadata={() => header}
          renderGutterUtility={(getHoveredLine) => (
            <button
              className="gutter-add"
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
              const p = m.pending
              return (
                <CommentBox
                  placeholder="Draft a comment… (⌘↵ to save, Esc to cancel)"
                  submitLabel="Add draft"
                  onSubmit={(body) => {
                    onAdd({ filePath: file.name, side: p.side, lineNumber: p.lineNumber, lineContent: lineContent(file, p.side, p.lineNumber), body })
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
            return <Thread comment={m} onUpdate={onUpdate} onReply={onReply} onDelete={onDelete} />
          }}
        />
      )}
    </div>
  )
})
