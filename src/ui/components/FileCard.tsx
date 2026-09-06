import { memo, useState } from 'react'
import { FileDiff } from '@pierre/diffs/react'
import type { AnnotationSide, DiffLineAnnotation, FileDiffMetadata } from '@pierre/diffs'
import type { Comment } from '../../types'
import type { DiffStyle } from '../App'
import { Thread } from './Thread'
import { CommentBox } from './CommentBox'

type Pending = { side: AnnotationSide; lineNumber: number }
type Anno = Comment | { pending: Pending }

interface Props {
  file: FileDiffMetadata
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

export const FileCard = memo(function FileCard({ file, diffStyle, viewed, onToggleViewed, comments, onAdd, onUpdate, onReply, onDelete }: Props) {
  const [pending, setPending] = useState<Pending | null>(null)

  const annotations = [
    ...comments.map((c) => ({ side: c.side, lineNumber: c.lineNumber, metadata: c as Anno })),
    ...(pending ? [{ side: pending.side, lineNumber: pending.lineNumber, metadata: { pending } as Anno }] : []),
  ] as DiffLineAnnotation<Anno>[]

  const viewedBox = (
    <label className="viewed" onClick={(e) => e.stopPropagation()}>
      <input type="checkbox" checked={viewed} onChange={onToggleViewed} /> viewed
    </label>
  )

  return (
    <div className={`file ${viewed ? 'is-viewed' : ''}`} id={`file-${file.name}`}>
      {viewed ? (
        <div className="file-collapsed">
          <span className="mono">{file.name}</span>
          {viewedBox}
        </div>
      ) : (
        <FileDiff<Anno>
          fileDiff={file}
          options={{
            diffStyle,
            stickyHeader: true,
            expansionLineCount: 20,
            enableGutterUtility: true,
            theme: { dark: 'github-dark', light: 'github-light' },
            themeType: 'system',
          }}
          lineAnnotations={annotations}
          renderHeaderMetadata={() => viewedBox}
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
            if ('pending' in a.metadata) {
              const p = a.metadata.pending
              return (
                <CommentBox
                  placeholder="Leave a comment… (⌘↵ to submit, Esc to cancel)"
                  onSubmit={(body) => {
                    onAdd({ filePath: file.name, side: p.side, lineNumber: p.lineNumber, lineContent: lineContent(file, p.side, p.lineNumber), body })
                    setPending(null)
                  }}
                  onCancel={() => setPending(null)}
                />
              )
            }
            return <Thread comment={a.metadata} onUpdate={onUpdate} onReply={onReply} onDelete={onDelete} />
          }}
        />
      )}
    </div>
  )
})
