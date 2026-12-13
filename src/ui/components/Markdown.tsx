import type { ReactNode } from 'react'

/**
 * The Markdown a review comment actually uses, and no more: code spans and
 * fenced blocks, bold, italics, links and lists. Comments quote code all the
 * time, and as plain text a quoted snippet is a run of prose with stray
 * backticks in it.
 *
 * Built as elements rather than as HTML, so nothing a comment says is ever
 * parsed as markup: a comment can come from an agent or from another machine.
 * Italics take asterisks only; an underscore is far more often a snake_case
 * name than emphasis.
 */
const INLINE = /(`[^`\n]+`)|(\*\*[^*\n]+\*\*)|(\*[^*\s][^*\n]*\*)|(\[[^\]\n]+\]\(https?:\/\/[^\s)]+\))/g

function inline(text: string): ReactNode[] {
  const out: ReactNode[] = []
  let last = 0
  for (const m of text.matchAll(INLINE)) {
    if (m.index > last) out.push(text.slice(last, m.index))
    const t = m[0]
    const key = m.index
    if (m[1]) out.push(<code key={key}>{t.slice(1, -1)}</code>)
    else if (m[2]) out.push(<strong key={key}>{inline(t.slice(2, -2))}</strong>)
    else if (m[3]) out.push(<em key={key}>{inline(t.slice(1, -1))}</em>)
    else {
      const split = t.indexOf('](')
      out.push(<a key={key} href={t.slice(split + 2, -1)} target="_blank" rel="noreferrer noopener">{t.slice(1, split)}</a>)
    }
    last = m.index + t.length
  }
  if (last < text.length) out.push(text.slice(last))
  return out
}

type Block = { kind: 'code'; lines: string[] } | { kind: 'list'; ordered: boolean; items: string[] } | { kind: 'text'; lines: string[] }

const ITEM = /^\s*(?:[-*]|(\d+)[.)])\s+(.*)$/

function blocks(text: string): Block[] {
  const out: Block[] = []
  let fence: string[] | null = null
  for (const line of text.split('\n')) {
    if (line.trimStart().startsWith('```')) {
      if (fence) out.push({ kind: 'code', lines: fence })
      fence = fence ? null : []
      continue
    }
    if (fence) {
      fence.push(line)
      continue
    }
    const last = out[out.length - 1]
    const item = ITEM.exec(line)
    if (item) {
      const ordered = item[1] !== undefined
      if (last?.kind === 'list' && last.ordered === ordered) last.items.push(item[2])
      else out.push({ kind: 'list', ordered, items: [item[2]] })
    } else if (!line.trim()) {
      // a blank line ends the paragraph; the next line of text starts another
      if (last?.kind === 'text') out.push({ kind: 'text', lines: [] })
    } else if (last?.kind === 'text') last.lines.push(line)
    else out.push({ kind: 'text', lines: [line] })
  }
  // a fence never closed is still code: the comment was cut short, not meant as prose
  if (fence) out.push({ kind: 'code', lines: fence })
  return out.filter((b) => b.kind !== 'text' || b.lines.length > 0)
}

export function Markdown({ text, className = '' }: { text: string; className?: string }) {
  return (
    <div className={`md ${className}`}>
      {blocks(text).map((b, i) => {
        if (b.kind === 'code') return <pre key={i}><code>{b.lines.join('\n')}</code></pre>
        if (b.kind === 'list') {
          const items = b.items.map((it, j) => <li key={j}>{inline(it)}</li>)
          return b.ordered ? <ol key={i}>{items}</ol> : <ul key={i}>{items}</ul>
        }
        return <p key={i}>{inline(b.lines.join('\n'))}</p>
      })}
    </div>
  )
}
