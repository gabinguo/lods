import { useEffect, useRef, useState } from 'react'
import type { Meta } from '../../types'
import { Icon } from '../icons'
import { ago } from '../ago'
import { Dropdown, MenuItem } from './Dropdown'

/** what the view picker says it is showing */
function viewLabel(meta: Meta, commit: string): string {
  if (commit === 'all') return 'All changes'
  const round = /^since:?(\d+)?(?:\.\.(\d+))?$/.exec(commit)
  if (round) {
    if (round[2]) return `Round ${round[1]} to ${round[2]}`
    return `Since round ${round[1] ?? meta.patchsets.at(-1)?.n ?? ''}`
  }
  const c = meta.commits.find((x) => x.sha === commit)
  return `Commit ${c?.short ?? commit.slice(0, 7)}`
}

/** which repository and branch is under review and against what; opens the list of bases */
export function BasePicker({ meta, onBase, ask = 0 }: { meta: Meta; onBase: (base: string | null) => void; /** when the list was last asked for from elsewhere, in ms */ ask?: number }) {
  const [open, setOpen] = useState(false)
  const baseBtn = useRef<HTMLButtonElement>(null)
  const close = () => setOpen(false)
  // an old request must not open it again each time the side bar comes back
  useEffect(() => {
    if (ask > Date.now() - 1000) setOpen(true)
  }, [ask])
  const base = meta.base ?? 'HEAD'
  return (
    <>
      <button
        ref={baseBtn}
        type="button"
        className="pick pick-base"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        title={`Reviewing ${meta.repoName}: ${meta.branch} and the working tree against ${base}${meta.base ? ', from where they meet' : ''}. Change the base`}
      >
        <span className="pick-names">
          <strong className="pick-repo">{meta.repoName}</strong>
          <span className="pick-range">
            <Icon.branch size={13} className="pick-icon" aria-hidden="true" />
            <span className="pick-branch">{meta.branch}</span>
            <span className="pick-against">against {base}</span>
          </span>
        </span>
        <Icon.caretDown size={11} className="pick-icon" aria-hidden="true" />
      </button>
      <Dropdown open={open} onClose={close} anchor={baseBtn} label="Review base" className="rb-menu">
        <div className="menu-label">Review against</div>
        <MenuItem on={!meta.base} icon={<Icon.file size={15} />} title="Working tree only" sub="uncommitted changes, against HEAD" onPick={() => (onBase(null), close())} />
        {meta.base && !meta.refs.includes(meta.base) && (
          <MenuItem on icon={<Icon.commit size={15} />} title={<span className="mono">{meta.base}</span>} sub="in use now" onPick={close} />
        )}
        {meta.refs.map((r) => (
          <MenuItem key={r} on={meta.base === r} icon={<Icon.branch size={15} />} title={<span className="mono">{r}</span>} sub={`${meta.branch} since it left ${r}`} onPick={() => (onBase(r), close())} />
        ))}
      </Dropdown>
    </>
  )
}

/** every change, one commit, or what changed since a round */
export function ViewPicker({ meta, commit, read, onCommit }: { meta: Meta; commit: string; /** commits read to the end */ read: Set<string>; onCommit: (c: string) => void }) {
  const [open, setOpen] = useState(false)
  const viewBtn = useRef<HTMLButtonElement>(null)
  const close = () => setOpen(false)
  const base = meta.base ?? 'HEAD'
  const rounds = [...meta.patchsets].reverse()
  return (
    <>
      <button
        ref={viewBtn}
        type="button"
        className="pick pick-view"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        title="Show every change, one commit, or what changed since a round"
      >
        {viewLabel(meta, commit)}
        <Icon.caretDown size={11} className="pick-icon" aria-hidden="true" />
      </button>
      <Dropdown open={open} onClose={close} anchor={viewBtn} label="What this view shows" className="rb-menu">
        <div className="menu-label">View</div>
        <MenuItem on={commit === 'all'} icon={<Icon.explorer size={15} />} title="All changes" sub={`${base} → ${meta.branch} and the working tree`} onPick={() => (onCommit('all'), close())} />
        {rounds.map((r) => (
          <MenuItem
            key={r.n}
            on={commit === `since:${r.n}`}
            icon={<Icon.round size={15} />}
            title={`Since round ${r.n}`}
            sub={`${r.label ? `${r.label} · ` : ''}${ago(r.at)}`}
            onPick={() => (onCommit(`since:${r.n}`), close())}
          />
        ))}
        {meta.commits.length > 0 && (
          <>
            <div className="menu-sep" />
            <div className="menu-label">One commit</div>
            {meta.commits.map((c) => (
              <MenuItem
                key={c.sha}
                on={commit === c.sha}
                icon={read.has(c.sha) ? <Icon.viewed size={15} weight="fill" className="menu-read" /> : <Icon.commit size={15} />}
                title={
                  <>
                    <span className="mono menu-sha">{c.short}</span> {c.subject}
                  </>
                }
                sub={`${read.has(c.sha) ? 'viewed · ' : ''}${c.author} · ${ago(c.date)}`}
                onPick={() => (onCommit(c.sha), close())}
              />
            ))}
          </>
        )}
      </Dropdown>
    </>
  )
}
