import { useEffect, useState, type ButtonHTMLAttributes, type ComponentType } from 'react'
import type { FileDiffMetadata } from '@pierre/diffs'
import type { IconProps } from '@phosphor-icons/react'
import type { Comment } from '../../types'
import { Icon } from '../icons'

/*
 * small parts every area of the workbench shares, so a status letter, a
 * comment count or a progress ring looks the same in the explorer, the file
 * header, the palette and the review bar. Their styles live in styles/base.css.
 */

/** git's own one-letter name for what happened to a file */
export type StatusLetter = 'A' | 'M' | 'D' | 'R'

export const statusLetter = (type: FileDiffMetadata['type']): StatusLetter =>
  type === 'new' ? 'A' : type === 'deleted' ? 'D' : type === 'rename-pure' || type === 'rename-changed' ? 'R' : 'M'


/** what happened to a file in a word, for one that is not simply edited: most are, and saying so on every row says nothing */
export function StatusWord({ type }: { type: FileDiffMetadata['type'] }) {
  const l = statusLetter(type)
  if (l === 'M') return null
  return <span className={`status-word s-${l}`}>{l === 'A' ? 'new' : l === 'D' ? 'deleted' : 'renamed'}</span>
}

/** lines added and removed */
export function DiffStat({ add, del }: { add: number; del: number }) {
  return (
    <span className="delta mono" title={`${add} line${add === 1 ? '' : 's'} added, ${del} removed`}>
      {(add > 0 || del === 0) && <span className="add">+{add}</span>}
      {del > 0 && <span className="del">−{del}</span>}
    </span>
  )
}

/** a ring that fills as the parts of something are read: hunks of a file, files of a review */
export function ProgressRing({ done, total, size = 14, label }: { done: number; total: number; size?: number; label?: string }) {
  const r = 5.5
  const c = 2 * Math.PI * r
  const part = total ? Math.min(1, done / total) : 0
  return (
    <svg className="ring" width={size} height={size} viewBox="0 0 14 14" role="img" aria-label={label ?? `${done} of ${total}`}>
      <circle cx="7" cy="7" r={r} className="ring-track" />
      {/* a round cap draws a dot even at nothing */}
      {part > 0 && <circle cx="7" cy="7" r={r} className="ring-fill" strokeDasharray={`${(part * c).toFixed(2)} ${c.toFixed(2)}`} />}
    </svg>
  )
}

/** where a thread stands, as a word: colour alone would not say it */
export function StatusChip({ status }: { status: Comment['status'] }) {
  return <span className={`chip chip-${status}`}>{status === 'open' ? 'Open' : status === 'draft' ? 'Draft' : 'Resolved'}</span>
}

/** how many comments something holds; a button when it can take you to them */
export function CommentCount({ n, title, answered, onClick }: { n: number; title?: string; /** one of them has an answer waiting on you */ answered?: boolean; onClick?: (e: React.MouseEvent) => void }) {
  const inner = (
    <>
      <Icon.comment size={12} weight="bold" />
      {n}
    </>
  )
  return onClick ? (
    <button type="button" className={`count-pill${answered ? ' is-answered' : ''}`} title={title} aria-label={title ?? `${n} comment${n === 1 ? '' : 's'}`} onClick={onClick}>
      {inner}
    </button>
  ) : (
    <span className="count-pill" title={title}>
      {inner}
    </span>
  )
}

const HUES = ['#3f6fd1', '#b4583a', '#7a55c7', '#23877a', '#b2497b', '#557f2f']

/** who wrote it: an initial on a colour picked from the name, so one author keeps one colour */
export function Avatar({ name, size = 20 }: { name: string; size?: number }) {
  const key = name.trim().toLowerCase() || '?'
  // the reviewer is always the first colour; everyone else is hashed across the rest
  const hue = key === 'you' ? HUES[0] : HUES[1 + (([...key].reduce((h, ch) => h * 31 + ch.charCodeAt(0), 7) >>> 0) % (HUES.length - 1))]
  return (
    <span className="avatar" aria-hidden="true" style={{ width: size, height: size, background: hue, fontSize: Math.round(size * 0.5) }}>
      {key[0].toUpperCase()}
    </span>
  )
}

type IconButtonProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> & {
  icon: ComponentType<IconProps>
  /** names the action for the pointer (tooltip) and for a screen reader alike; put the key in it */
  label: string
  /** pressed or open: drawn filled */
  active?: boolean
  size?: number
  weight?: IconProps['weight']
}

/** a square, borderless tool button: the icon is the label, the tooltip says it in words */
export function IconButton({ icon: Glyph, label, active, size = 16, weight, className, ...rest }: IconButtonProps) {
  return (
    <button type="button" {...rest} className={`icon-btn${active ? ' on' : ''}${className ? ` ${className}` : ''}`} aria-label={label} title={label}>
      <Glyph size={size} weight={weight} />
    </button>
  )
}

/** copies text and answers in place: the clipboard can refuse, and a click that does nothing reads as copied */
export function CopyButton({ text, label, words = false, className = '' }: { text: string; label: string; words?: boolean; className?: string }) {
  const [said, setSaid] = useState<null | 'Copied' | 'Could not copy'>(null)
  useEffect(() => {
    if (!said) return
    const t = setTimeout(() => setSaid(null), 1600)
    return () => clearTimeout(t)
  }, [said])
  const Glyph = said === 'Copied' ? Icon.check : said ? Icon.warning : Icon.copy
  return (
    <button
      type="button"
      className={`${words ? 'text-btn' : 'icon-btn sm'}${said ? ' said' : ''} ${className}`}
      aria-label={said ?? label}
      title={said ?? label}
      onClick={() => navigator.clipboard.writeText(text).then(() => setSaid('Copied'), () => setSaid('Could not copy'))}
    >
      <Glyph size={13} aria-hidden="true" />
      {words && (said ?? 'Copy')}
    </button>
  )
}
