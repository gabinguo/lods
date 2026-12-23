import { useRef } from 'react'
import type { FileDiffMetadata } from '@pierre/diffs'
import type { Comment, Meta } from '../../types'
import type { Unsent } from '../boxes'
import { Icon } from '../icons'
import { Dropdown } from './Dropdown'

interface Props {
  meta: Meta
  /** what the diff shows: 'all', a commit sha, or 'since:N' */
  commit: string
  /** the files in this view, after scope and filter */
  files: FileDiffMetadata[]
  viewed: Set<string>
  hunkProgress: Map<string, { done: number; total: number }>
  /** every comment of the review, for what a hand-off would carry */
  allComments: Comment[]
  draftsTotal: number
  /** writing not posted yet: a hand-off does not carry it */
  unsent: Unsent[]
  onUnsent: (u: Unsent) => void
  onSubmitReview: () => void
  onMarkRound: () => void
  /** a few words on the review as a whole; when written, they lead the hand-off */
  summary: string
  onSummary: (v: string) => void
  /** copies what is unresolved and marks a round, so the agent's edits land after it */
  onCopyForAgent: () => void
  onNextUnviewed: () => void
  /** there is a tick to take back, and what does it */
  onUndoTick?: () => void
  /** kept by the page: the palette and the last file viewed open the panel too */
  open: boolean
  onOpen: (open: boolean) => void
}

/** the button that ends a pass, and the panel of ways to end it */
export function FinishReview(p: Props) {
  const { meta, summary, open } = p
  const finishBtn = useRef<HTMLButtonElement>(null)
  const close = () => p.onOpen(false)

  const total = p.files.length
  const viewed = p.files.filter((f) => p.viewed.has(f.name)).length
  const partly = p.files.reduce((sum, f) => {
    const h = p.hunkProgress.get(f.name)
    return h ? sum + h.done / h.total : sum
  }, 0)
  const started = p.files.filter((f) => p.hunkProgress.has(f.name)).length
  // nothing to be done is not the same as done: an empty view must not read as a finished review
  const done = total > 0 && viewed === total
  // the panel speaks for the whole review, like the hand-off it offers: a view
  // that shows only some comments would otherwise count fewer than it copies
  const openCount = p.allComments.filter((c) => c.status === 'open').length
  const resolved = p.allComments.filter((c) => c.status === 'resolved').length
  const unresolved = p.allComments.filter((c) => c.status !== 'resolved').length
  const handOff = unresolved > 0 || summary.trim() !== ''
  const nextRound = (meta.patchsets.at(-1)?.n ?? 0) + 1
  const base = meta.base ?? 'HEAD'

  return (
    <>
      <button
        ref={finishBtn}
        type="button"
        className={`rb-finish${open ? ' open' : ''}`}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => p.onOpen(!open)}
        title="Submit drafts, mark a round, or hand the open comments to an agent"
      >
        <span>Finish<span className="finish-word"> review</span></span>
        {p.draftsTotal > 0 && (
          <span className="rb-badge" aria-label={`${p.draftsTotal} draft${p.draftsTotal > 1 ? 's' : ''}`}>
            {p.draftsTotal}
          </span>
        )}
      </button>
      <Dropdown open={open} onClose={close} anchor={finishBtn} align="right" label="Finish review" role="dialog" className="rb-finish-panel">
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
              {viewed} of {total} files viewed{p.commit === 'all' ? '' : ' in this view'}
            </b>
            {started > 0 && <span className="fp-dim">{started} read part of the way</span>}
          </div>
          <span className="rb-meter fp-meter" aria-hidden="true">
            <i className="rb-meter-part" style={{ transform: `scaleX(${total ? (viewed + partly) / total : 0})` }} />
            <i className="rb-meter-done" style={{ transform: `scaleX(${total ? viewed / total : 0})` }} />
          </span>
          {!done && total > 0 && (
            <button type="button" className="linkish fp-next" data-key="u" onClick={p.onNextUnviewed}>
              <Icon.arrowRight size={13} aria-hidden="true" />
              Go to the next file not viewed <kbd>u</kbd>
            </button>
          )}
          {/* the last v opens this panel, one pressed by mistake included */}
          {done && p.onUndoTick && (
            <button type="button" className="linkish fp-next" data-key="z" onClick={p.onUndoTick}>
              <Icon.reopen size={13} aria-hidden="true" />
              Take back the last tick <kbd>z</kbd>
            </button>
          )}
        </div>
        <div className="fp-section fp-counts">
          <span className="fp-dim">Comments</span>
          <span className="chip chip-open">{openCount} open</span>
          {/* drafts only come from the API; a chip that always says 0 is noise */}
          {p.draftsTotal > 0 && (
            <span className="chip chip-draft">
              {p.draftsTotal} draft{p.draftsTotal === 1 ? '' : 's'}
            </span>
          )}
          <span className="chip chip-resolved">{resolved} resolved</span>
        </div>
        {p.unsent.length > 0 && (
          <div className="fp-section fp-unsent">
            <b>
              <Icon.draft size={14} aria-hidden="true" />
              {p.unsent.length} unsent comment{p.unsent.length > 1 ? 's' : ''}, not handed over
            </b>
            {p.unsent.map((u) => (
              <button key={u.key} type="button" className="linkish" title={u.path} onClick={() => (close(), p.onUnsent(u))}>
                {u.path.split('/').pop()}
              </button>
            ))}
          </div>
        )}
        <label className="fp-section fp-summary">
          <span className="fp-dim">Summary for the agent</span>
          <textarea
            rows={2}
            value={summary}
            placeholder="Optional: what matters most, what to leave alone…"
            onChange={(e) => p.onSummary(e.target.value)}
            onKeyDown={(e) => {
              // typing here is not a review shortcut; Escape still closes the panel
              if (e.key !== 'Escape') e.stopPropagation()
              if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && handOff) (e.preventDefault(), p.onCopyForAgent(), close())
            }}
          />
        </label>
        <div className="fp-actions">
          {p.draftsTotal > 0 && (
            <button type="button" className="primary fp-action" data-key="S" onClick={() => (p.onSubmitReview(), close())}>
              <Icon.submit size={15} aria-hidden="true" />
              <span className="fp-action-text">
                Submit {p.draftsTotal} draft{p.draftsTotal > 1 ? 's' : ''}
              </span>
              <kbd>⇧S</kbd>
            </button>
          )}
          <button type="button" className="fp-action" data-key="m" onClick={() => (p.onMarkRound(), close())}>
            <Icon.round size={15} aria-hidden="true" />
            <span className="fp-action-text">
              Mark review round {nextRound}
              <span className="fp-action-sub">Later, review only what changed after this point</span>
            </span>
            <kbd>m</kbd>
          </button>
          <button type="button" className="fp-action" disabled={!handOff} onClick={() => (p.onCopyForAgent(), close())}>
            <Icon.copy size={15} aria-hidden="true" />
            <span className="fp-action-text">
              {unresolved
                ? `Copy ${unresolved} unresolved comment${unresolved > 1 ? 's' : ''}${summary.trim() ? ' and the summary' : ''} for an agent`
                : summary.trim()
                  ? 'Copy the summary for an agent'
                  : 'No unresolved comments to hand over'}
              {handOff && <span className="fp-action-sub">Marks a round too, to review just the agent’s edits</span>}
            </span>
          </button>
        </div>
      </Dropdown>
    </>
  )
}
