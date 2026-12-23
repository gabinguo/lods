import type { ReactNode } from 'react'
import { CopyButton } from './ui'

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

/** for a code span that names somewhere to go: how to get there, and a shorter name for it when there is one. `title` when it does not go to the diff */
type Link = (code: string) => { go: () => void; label: string; title?: string } | undefined

function inline(text: string, link?: Link): ReactNode[] {
  const out: ReactNode[] = []
  let last = 0
  for (const m of text.matchAll(INLINE)) {
    if (m.index > last) out.push(text.slice(last, m.index))
    const t = m[0]
    const key = m.index
    if (m[1]) {
      const full = t.slice(1, -1)
      const to = link?.(full)
      out.push(to ? <button key={key} type="button" className="code-link" title={to.title ?? `Go to ${full}`} onClick={to.go}><code>{to.label}</code></button> : <code key={key}>{full}</code>)
    }
    else if (m[2]) out.push(<strong key={key}>{inline(t.slice(2, -2), link)}</strong>)
    else if (m[3]) out.push(<em key={key}>{inline(t.slice(1, -1), link)}</em>)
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

export function Markdown({ text, className = '', link, copyCode = false }: { text: string; className?: string; link?: Link; copyCode?: boolean }) {
  return (
    <div className={`md ${className}`}>
      {blocks(text).map((b, i) => {
        if (b.kind === 'code') {
          const code = b.lines.join('\n')
          const pre = <pre key={i}><code>{code}</code></pre>
          return copyCode ? <div key={i} className="code-block">{pre}<CopyButton text={code} label="Copy this code" /></div> : pre
        }
        if (b.kind === 'list') {
          const items = b.items.map((it, j) => <li key={j}>{inline(it, link)}</li>)
          return b.ordered ? <ol key={i}>{items}</ol> : <ul key={i}>{items}</ul>
        }
        return <p key={i}>{inline(b.lines.join('\n'), link)}</p>
      })}
    </div>
  )
}
