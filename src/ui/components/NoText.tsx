import type { FileDiffMetadata } from '@pierre/diffs'
import { useState } from 'react'
import { imageUrl } from '../api'
import { Icon } from '../icons'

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

const IMAGE = /\.(png|jpe?g|gif|webp|avif|bmp|ico)$/i

/** The versions of a picture the diff holds, old first; none for any other file. */
function pictures(f: FileDiffMetadata) {
  const side = (label: string, path: string, oid?: string) => (oid && !/^0+$/.test(oid) && !EMPTY.test(oid) && IMAGE.test(path) ? [{ label, path, oid }] : [])
  const [before, after] = f.type === 'new' ? ['', 'Added'] : ['Before', 'After']
  return [...side(before, f.prevName ?? f.name, f.prevObjectId), ...side(after, f.name, f.newObjectId)]
}

function Picture({ label, src, onFail }: { label: string; src: string; onFail: () => void }) {
  const [size, setSize] = useState('')
  return (
    <figure>
      <figcaption>{label} {size && <span>{size}</span>}</figcaption>
      <img src={src} alt={label} onError={onFail} onLoad={(e) => setSize(`${e.currentTarget.naturalWidth} × ${e.currentTarget.naturalHeight}`)} />
    </figure>
  )
}

/** the page of a file with no changed lines to show: it says why, or it reads as a diff that failed to load */
export function NoText({ file, commit, bytes, onOpen }: { file: FileDiffMetadata; commit: string; bytes?: number; onOpen: () => void }) {
  // one the browser cannot draw is left out, and with none left the page says what the file is
  const [failed, setFailed] = useState<string[]>([])
  const shown = pictures(file).filter((p) => !failed.includes(p.oid))
  if (shown.length) {
    return (
      <div className="file-pictures">
        {shown.map((p) => <Picture key={p.oid} label={p.label} src={imageUrl(p.path, p.oid, commit)} onFail={() => setFailed((f) => [...f, p.oid])} />)}
        {file.type === 'deleted' && (
          <figure>
            <figcaption>After</figcaption>
            <div className="picture-gone"><Icon.close size={40} aria-hidden="true" />Deleted</div>
          </figure>
        )}
      </div>
    )
  }
  const { title, text } = bytes ? { title: 'Too large to show as a diff', text: `A new file with ${fileSize(bytes)} of text. Read it beside the review instead.` } : what(file)
  return (
    <div className="file-held">
      <strong>{title}</strong>
      {text && <p>{text}</p>}
      {!!bytes && <button type="button" onClick={onOpen}>Open the file</button>}
    </div>
  )
}
