import type { FileDiffMetadata } from '@pierre/diffs'

/** git's id for a file with nothing in it */
const EMPTY = /^e69de29/

export const fileSize = (bytes: number) => (bytes < 1024 * 1024 ? `${Math.round(bytes / 1024)} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`)

/** What changed in a file the diff has no lines for. */
function what(f: FileDiffMetadata): { title: string; text?: string } {
  const mode = f.prevMode && f.mode && f.prevMode !== f.mode ? `Mode changed from ${f.prevMode} to ${f.mode}.` : ''
  if (f.type === 'rename-pure') return { title: 'Renamed, contents unchanged', text: `It was ${f.prevName}. ${mode}` }
  if (EMPTY.test(f.newObjectId ?? '')) return { title: f.type === 'new' ? 'New empty file' : 'Emptied file' }
  if (EMPTY.test(f.prevObjectId ?? '') && f.type === 'deleted') return { title: 'Deleted empty file' }
  if (mode && !f.newObjectId) return { title: 'Only the file mode changed', text: `From ${f.prevMode} to ${f.mode}. ${f.mode === '100755' ? 'It can now be run as a program.' : f.prevMode === '100755' ? 'It can no longer be run as a program.' : ''}` }
  return { title: 'Binary file', text: `There is no text to compare. ${mode}` }
}

/** the page of a file with no changed lines to show: it says why, or it reads as a diff that failed to load */
export function NoText({ file, bytes, onOpen }: { file: FileDiffMetadata; bytes?: number; onOpen: () => void }) {
  const { title, text } = bytes ? { title: 'Too large to show as a diff', text: `A new file with ${fileSize(bytes)} of text. Read it beside the review instead.` } : what(file)
  return (
    <div className="file-held">
      <strong>{title}</strong>
      {text && <p>{text}</p>}
      {!!bytes && <button type="button" onClick={onOpen}>Open the file</button>}
    </div>
  )
}
