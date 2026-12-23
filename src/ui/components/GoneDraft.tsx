import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { clearDraft, holdKeys, isWanted, readDraft, takeHeldKeys, writeDraft } from '../drafts'

/**
 * The file left the change while a comment on it was being written. What was
 * typed stays under the reviewer's hands: the next words would otherwise land
 * on another file, where every letter is a shortcut.
 */
export function GoneDraft({ path, drafts, onCopied, onDiscard }: { path: string; drafts: string[]; onCopied: (ok: boolean) => void; onDiscard: () => void }) {
  const [texts, setTexts] = useState(() => drafts.map((key) => readDraft(key) ?? ''))
  const fields = useRef<(HTMLTextAreaElement | null)[]>([])
  const write = (i: number, text: string) => {
    writeDraft(drafts[i], text)
    setTexts((all) => all.map((t, j) => (j === i ? text : t)))
  }
  useEffect(() => {
    // the text being written goes on here, with the keys held for its box
    const i = Math.max(0, drafts.findIndex(isWanted))
    const t = fields.current[i]!
    const { typed, caret: [from, to] = [t.value.length, t.value.length] } = takeHeldKeys()
    t.focus()
    t.setSelectionRange(from, to)
    if (!typed) return
    t.setRangeText(typed, from, to, 'end')
    write(i, t.value)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  // the file can come back, and then the box does: it goes on under the same hands
  useLayoutEffect(() => {
    const all = fields.current
    return () => {
      const i = all.findIndex((t) => t && t === document.activeElement)
      if (i >= 0) holdKeys(drafts[i], [all[i]!.selectionStart, all[i]!.selectionEnd])
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  return (
    <div className="file-held gone">
      <strong>This file is no longer in the change</strong>
      <p className="mono">{path}</p>
      <p>What you were writing is kept here.</p>
      {drafts.map((key, i) => (
        <textarea
          key={key}
          ref={(t) => { if (t) fields.current[i] = t }}
          rows={5}
          value={texts[i]}
          aria-label={`Your unsent comment on ${path}`}
          onChange={(e) => write(i, e.target.value)}
        />
      ))}
      <div className="gone-actions">
        <button type="button" className="primary" onClick={() => void navigator.clipboard.writeText(texts.join('\n\n')).then(() => onCopied(true), () => onCopied(false))}>Copy</button>
        <button
          type="button"
          onClick={() => {
            for (const key of drafts) clearDraft(key)
            onDiscard()
          }}
        >Discard and go on</button>
      </div>
    </div>
  )
}
