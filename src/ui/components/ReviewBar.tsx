import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { FileDiffMetadata } from '@pierre/diffs'
import type { Comment, Meta } from '../../types'
import type { DiffStyle } from '../App'
import { Icon } from '../icons'
import { ago } from '../ago'
import { totalStat } from '../diffStat'
import { Logo } from './Logo'
import { DiffStat } from './ui'

interface Props {
  meta: Meta
  /** what the diff shows: 'all', a commit sha, or 'since:N' */
  commit: string
  onCommit: (c: string) => void
  onBase: (base: string | null) => void
  /** the files in this view, after scope and filter */
  files: FileDiffMetadata[]
  viewed: Set<string>
  hunkProgress: Map<string, { done: number; total: number }>
  /** comments this view can show */
  comments: Comment[]
  /** every comment of the review, for what a hand-off would carry */
  allComments: Comment[]
  draftsTotal: number
  diffStyle: DiffStyle
  onDiffStyle: (s: DiffStyle) => void
  onShowComments: () => void
  onSubmitReview: () => void
  onMarkRound: () => void
  onCopyForAgent: () => void
  onNextUnviewed: () => void
  /** a request from elsewhere (the palette) to open the finish panel; the nonce re-fires it */
  openFinish?: number
}

/** what the view picker says it is showing */
export function viewLabel(meta: Meta, commit: string): string {
  if (commit === 'all') return 'All changes'
  const round = /^since:?(\d+)?(?:\.\.(\d+))?$/.exec(commit)
  if (round) {
    if (round[2]) return `Round ${round[1]} to ${round[2]}`
    return `Since round ${round[1] ?? meta.patchsets.at(-1)?.n ?? ''}`
  }
  const c = meta.commits.find((x) => x.sha === commit)
  return `Commit ${c?.short ?? commit.slice(0, 7)}`
}

/**
 * a menu or a panel that drops from a control in the bar. It closes on Escape,
 * on a click anywhere else, and hands focus back to the control that opened it,
 * so the keyboard is never left on something that just disappeared.
 */
function Dropdown({
  open,
  onClose,
  anchor,
  align = 'left',
  label,
  role = 'menu',
  className = '',
  children,
}: {
  open: boolean
  onClose: () => void
  anchor: React.RefObject<HTMLElement | null>
  align?: 'left' | 'right'
  label: string
  role?: 'menu' | 'dialog'
  className?: string
  children: ReactNode
}) {
  const ref = useRef<HTMLDivElement>(null)
  const close = useRef(onClose)
  close.current = onClose
  useEffect(() => {
    if (!open) return
    // a menu puts focus on its first item, so arrows and Enter work at once; a
    // panel takes focus itself, so Tab walks its actions without one being lit up front
    if (role === 'dialog') ref.current?.focus()
    else ref.current?.querySelector<HTMLElement>('[role^="menuitem"]')?.focus()
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node
      if (ref.current?.contains(t) || anchor.current?.contains(t)) return
      close.current()
    }
    window.addEventListener('pointerdown', onDown, true)
    return () => window.removeEventListener('pointerdown', onDown, true)
  }, [open, anchor, role])
  if (!open) return null
  const box = anchor.current?.getBoundingClientRect()
  const style: React.CSSProperties = box ? (align === 'left' ? { left: box.left, top: box.bottom + 6 } : { right: window.innerWidth - box.right, top: box.bottom + 6 }) : {}
  return (
    <div
      ref={ref}
      role={role}
      aria-label={label}
      tabIndex={role === 'dialog' ? -1 : undefined}
      className={`dropdown ${className}`}
      style={style}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.preventDefault()
          e.stopPropagation()
          close.current()
          anchor.current?.focus()
          return
        }
        if (role !== 'menu' || (e.key !== 'ArrowDown' && e.key !== 'ArrowUp')) return
        e.preventDefault()
        const items = [...(ref.current?.querySelectorAll<HTMLElement>('[role^="menuitem"]') ?? [])]
        const i = items.indexOf(document.activeElement as HTMLElement)
        items[(i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]?.focus()
      }}
    >
      {children}
    </div>
  )
}

function MenuItem({ on, icon, title, sub, onPick }: { on?: boolean; icon?: ReactNode; title: ReactNode; sub?: ReactNode; onPick: () => void }) {
  return (
    <button type="button" role="menuitemradio" aria-checked={!!on} className={`menu-item${on ? ' on' : ''}`} onClick={onPick}>
      <span className="menu-icon" aria-hidden="true">{icon}</span>
      <span className="menu-text">
        <span className="menu-title">{title}</span>
        {sub && <span className="menu-sub">{sub}</span>}
      </span>
      {on && <Icon.check size={14} className="menu-check" aria-hidden="true" />}
    </button>
  )
}

/**
 * the review bar: what is under review and against what, how far through it
 * you are, and the one action that ends a pass. Everything here used to be
 * spread over the side bar's title, the status strip and the Rounds panel.
 */
export function ReviewBar(p: Props) {
  const { meta } = p
  const [menu, setMenu] = useState<null | 'view' | 'base' | 'finish'>(null)
  const viewBtn = useRef<HTMLButtonElement>(null)
  const baseBtn = useRef<HTMLButtonElement>(null)
  const finishBtn = useRef<HTMLButtonElement>(null)
  const toggle = (m: 'view' | 'base' | 'finish') => setMenu((cur) => (cur === m ? null : m))
  useEffect(() => {
    if (p.openFinish) setMenu('finish')
  }, [p.openFinish])
  const close = () => setMenu(null)

  const { add, del } = totalStat(p.files)
  const total = p.files.length
  const viewed = p.files.filter((f) => p.viewed.has(f.name)).length
  const partly = p.files.reduce((sum, f) => {
    const h = p.hunkProgress.get(f.name)
    return h ? sum + h.done / h.total : sum
  }, 0)
  const started = p.files.filter((f) => p.hunkProgress.has(f.name)).length
  // nothing to be done is not the same as done: an empty view must not read as a finished review
  const done = total > 0 && viewed === total
  const open = p.comments.filter((c) => c.status === 'open').length
  const resolved = p.comments.filter((c) => c.status === 'resolved').length
  const unresolved = p.allComments.filter((c) => c.status !== 'resolved').length
  const nextRound = (meta.patchsets.at(-1)?.n ?? 0) + 1
  const base = meta.base ?? 'HEAD'
  const rounds = [...meta.patchsets].reverse()

  return (
    <header className="review-bar">
      <div className="rb-logo">
        <Logo size={20} />
      </div>
      <strong className="rb-repo" title={meta.repoName}>{meta.repoName}</strong>
      <span className="rb-sep" aria-hidden="true">/</span>
      <button
        ref={baseBtn}
        type="button"
        className="rb-compare"
        aria-haspopup="menu"
        aria-expanded={menu === 'base'}
        onClick={() => toggle('base')}
        title={`Reviewing ${meta.branch} and the working tree against ${base}${meta.base ? ', from where they meet' : ''}. Change the base`}
      >
        <span className="mono rb-base">{base}</span>
        <Icon.arrowRight size={12} className="rb-arrow" aria-hidden="true" />
        <Icon.branch size={14} className="rb-branch-icon" aria-hidden="true" />
        <span className="mono rb-branch">{meta.branch}</span>
        <span className="rb-worktree">+ working tree</span>
      </button>
      {meta.baseError && (
        <span className="rb-error" role="status" title={meta.baseError}>
          <Icon.warning size={14} aria-hidden="true" />
          base not found
        </span>
      )}
      <button
        ref={viewBtn}
        type="button"
        className="rb-view"
        aria-haspopup="menu"
        aria-expanded={menu === 'view'}
        onClick={() => toggle('view')}
        title="Show every change, one commit, or what changed since a round"
      >
        {viewLabel(meta, p.commit)}
        <Icon.caretDown size={12} aria-hidden="true" />
      </button>

      <span className="rb-gap" />

      <span className="rb-stat" title={`${total} file${total === 1 ? '' : 's'} in this view`}>
        <span className="rb-files">{total} file{total === 1 ? '' : 's'}</span>
        <DiffStat add={add} del={del} blocks />
      </span>
      <span className="rb-divider" aria-hidden="true" />
      <button
        type="button"
        className={`rb-progress${done ? ' all' : ''}`}
        onClick={p.onNextUnviewed}
        disabled={done || total === 0}
        title={done ? 'Every file in this view is viewed' : `${viewed} of ${total} files viewed${started ? `, ${started} read part of the way` : ''}. Go to the next file not viewed`}
      >
        {done ? (
          <span className="rb-progress-text">
            <Icon.viewed size={14} weight="fill" aria-hidden="true" />
            All {total} viewed
          </span>
        ) : (
          <span className="rb-progress-text">
            <b>{viewed}</b> / {total} viewed
          </span>
        )}
        <span
          className="rb-meter"
          role="progressbar"
          aria-label="Files viewed"
          aria-valuemin={0}
          aria-valuemax={total}
          aria-valuenow={viewed}
        >
          <i className="rb-meter-part" style={{ transform: `scaleX(${total ? (viewed + partly) / total : 0})` }} />
          <i className="rb-meter-done" style={{ transform: `scaleX(${total ? viewed / total : 0})` }} />
        </span>
      </button>
      <button type="button" className="rb-comments" onClick={p.onShowComments} title="Comments awaiting a reply in this view">
        <Icon.comments size={15} aria-hidden="true" />
        {open} open
      </button>
      <div className="segmented rb-layout" role="group" aria-label="Diff layout">
        {(['split', 'unified'] as const).map((s) => {
          const Glyph = s === 'split' ? Icon.split : Icon.unified
          return (
            <button
              key={s}
              type="button"
              className={p.diffStyle === s ? 'on' : ''}
              aria-pressed={p.diffStyle === s}
              onClick={() => p.onDiffStyle(s)}
              title={`Show the diff ${s === 'split' ? 'side by side' : 'as one column'}  (s)`}
            >
              <Glyph size={13} aria-hidden="true" />
              <span className="rb-layout-label">{s === 'split' ? 'Split' : 'Unified'}</span>
            </button>
          )
        })}
      </div>
      <button
        ref={finishBtn}
        type="button"
        className={`primary rb-finish${menu === 'finish' ? ' open' : ''}`}
        aria-haspopup="dialog"
        aria-expanded={menu === 'finish'}
        onClick={() => toggle('finish')}
        title="Submit drafts, mark a round, or hand the open comments to an agent"
      >
        Finish review
        {p.draftsTotal > 0 && (
          <span className="rb-badge" aria-label={`${p.draftsTotal} draft${p.draftsTotal > 1 ? 's' : ''}`}>
            {p.draftsTotal}
          </span>
        )}
      </button>

      <Dropdown open={menu === 'base'} onClose={close} anchor={baseBtn} label="Review base" className="rb-menu">
        <div className="menu-label">Review against</div>
        <MenuItem on={!meta.base} icon={<Icon.file size={15} />} title="Working tree only" sub="uncommitted changes, against HEAD" onPick={() => (p.onBase(null), close())} />
        {meta.base && !meta.refs.includes(meta.base) && (
          <MenuItem on icon={<Icon.commit size={15} />} title={<span className="mono">{meta.base}</span>} sub="given on the command line" onPick={close} />
        )}
        {meta.refs.map((r) => (
          <MenuItem key={r} on={meta.base === r} icon={<Icon.branch size={15} />} title={<span className="mono">{r}</span>} sub={`${meta.branch} since it left ${r}`} onPick={() => (p.onBase(r), close())} />
        ))}
      </Dropdown>

      <Dropdown open={menu === 'view'} onClose={close} anchor={viewBtn} label="What this view shows" className="rb-menu">
        <div className="menu-label">View</div>
        <MenuItem on={p.commit === 'all'} icon={<Icon.explorer size={15} />} title="All changes" sub={`${base} → ${meta.branch} and the working tree`} onPick={() => (p.onCommit('all'), close())} />
        {rounds.map((r) => (
          <MenuItem
            key={r.n}
            on={p.commit === `since:${r.n}`}
            icon={<Icon.round size={15} />}
            title={`Since round ${r.n}`}
            sub={`${r.label ? `${r.label} · ` : ''}${ago(r.at)}`}
            onPick={() => (p.onCommit(`since:${r.n}`), close())}
          />
        ))}
        {meta.commits.length > 0 && (
          <>
            <div className="menu-sep" />
            <div className="menu-label">One commit</div>
            {meta.commits.map((c) => (
              <MenuItem
                key={c.sha}
                on={p.commit === c.sha}
                icon={<Icon.commit size={15} />}
                title={
                  <>
                    <span className="mono menu-sha">{c.short}</span> {c.subject}
                  </>
                }
                sub={`${c.author} · ${ago(c.date)}`}
                onPick={() => (p.onCommit(c.sha), close())}
              />
            ))}
          </>
        )}
      </Dropdown>

      <Dropdown open={menu === 'finish'} onClose={close} anchor={finishBtn} align="right" label="Finish review" role="dialog" className="rb-finish-panel">
        <div className="fp-head">
          <div>
            <div className="fp-title">Finish review</div>
            <div className="fp-sub">
              {meta.branch} and the working tree, against <span className="mono">{base}</span>
            </div>
          </div>
        </div>
        <div className="fp-section">
          <div className="fp-line">
            <b>
              {viewed} of {total} files viewed
            </b>
            {started > 0 && <span className="fp-dim">{started} read part of the way</span>}
          </div>
          <span className="rb-meter fp-meter" aria-hidden="true">
            <i className="rb-meter-part" style={{ transform: `scaleX(${total ? (viewed + partly) / total : 0})` }} />
            <i className="rb-meter-done" style={{ transform: `scaleX(${total ? viewed / total : 0})` }} />
          </span>
          {!done && total > 0 && (
            <button type="button" className="linkish fp-next" onClick={() => (p.onNextUnviewed(), close())}>
              <Icon.arrowRight size={13} aria-hidden="true" />
              Go to the next file not viewed
            </button>
          )}
        </div>
        <div className="fp-section fp-counts">
          <span className="fp-dim">Comments</span>
          <span className="chip chip-open">{open} open</span>
          <span className="chip chip-draft">
            {p.draftsTotal} draft{p.draftsTotal === 1 ? '' : 's'}
          </span>
          <span className="chip chip-resolved">{resolved} resolved</span>
        </div>
        <div className="fp-actions">
          {p.draftsTotal > 0 && (
            <button type="button" className="primary fp-action" onClick={() => (p.onSubmitReview(), close())}>
              <Icon.submit size={15} aria-hidden="true" />
              <span className="fp-action-text">
                Submit {p.draftsTotal} draft{p.draftsTotal > 1 ? 's' : ''}
              </span>
              <kbd>⇧S</kbd>
            </button>
          )}
          <button type="button" className="fp-action" onClick={() => (p.onMarkRound(), close())}>
            <Icon.round size={15} aria-hidden="true" />
            <span className="fp-action-text">
              Mark review round {nextRound}
              <span className="fp-action-sub">Later, review only what changed after this point</span>
            </span>
            <kbd>m</kbd>
          </button>
          <button type="button" className="fp-action" disabled={unresolved === 0} onClick={() => (p.onCopyForAgent(), close())}>
            <Icon.copy size={15} aria-hidden="true" />
            <span className="fp-action-text">
              {unresolved ? `Copy ${unresolved} unresolved comment${unresolved > 1 ? 's' : ''} for an agent` : 'No unresolved comments to hand over'}
            </span>
          </button>
        </div>
      </Dropdown>
    </header>
  )
}
