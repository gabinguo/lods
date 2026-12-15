import type { Blame, Meta } from '../../types'
import { ago } from '../ago'
import { Icon } from '../icons'
import type { View } from './Sidebar'

interface Props {
  meta: Meta
  viewed: Set<string>
  /** the server stopped answering — the review on screen is a snapshot */
  offline: boolean
  /** git blame of the line the cursor is on */
  blame: (Blame & { line: number }) | null
  /** the file under the top of the diff, the one `v` ticks */
  active: string | null
  onToggleViewed: (path: string) => void
  onView: (v: View) => void
  onHelp: () => void
}

/** the workbench strip along the bottom: where the cursor is and who last
 *  touched that line, and whether the server is still there. The counts that
 *  used to sit here belong to the review bar now, which is never hidden. */
export function StatusBar(p: Props) {
  const isViewed = p.active ? p.viewed.has(p.active) : false
  return (
    <footer className="status-bar">
      <button onClick={() => p.onView('review')} title="Review rounds and commits">
        <Icon.branch size={13} aria-hidden="true" />
        {p.meta.branch}
      </button>
      {p.offline && (
        <span className="sb-offline" role="status" title="The lods server is not answering. Nothing you write can be saved until it is back.">
          <Icon.offline size={13} aria-hidden="true" />
          server not answering
        </span>
      )}
      {!p.offline && p.meta.stale !== false && (
        <span className="sb-offline" role="status" title="lods was rebuilt after this server started, so the page is newer than the server. Stop lods and start it again, or what the new page saves is lost.">
          <Icon.warning size={13} aria-hidden="true" />
          restart lods: server is out of date
        </span>
      )}
      {p.blame && (
        <span
          className="sb-blame"
          title={p.blame.uncommitted ? `line ${p.blame.line}: not committed yet` : `line ${p.blame.line}: ${p.blame.sha.slice(0, 8)} · ${p.blame.author} · ${new Date(p.blame.time * 1000).toLocaleString()}\n${p.blame.summary}`}
        >
          <Icon.commit size={13} aria-hidden="true" />
          <span className="sb-blame-text">
            {p.blame.uncommitted ? `line ${p.blame.line}: not committed yet` : `${p.blame.author}, ${ago(p.blame.time * 1000)} · ${p.blame.summary}`}
          </span>
        </span>
      )}
      <span className="sb-gap" />
      {p.active && (
        <button
          className={`sb-current${isViewed ? ' is-viewed' : ''}`}
          onClick={() => p.onToggleViewed(p.active!)}
          title={`${p.active}: ${isViewed ? 'viewed' : 'not viewed'}. Toggle viewed  (v)`}
          aria-pressed={isViewed}
        >
          {isViewed ? <Icon.viewed size={13} weight="fill" aria-hidden="true" /> : <span className="sb-box" aria-hidden="true" />}
          <span className="mono">{p.active.split('/').pop()}</span>
        </button>
      )}
      <button onClick={p.onHelp} title="Keyboard shortcuts  ( ? )" aria-label="Keyboard shortcuts">
        <Icon.keyboard size={14} aria-hidden="true" />
        <span className="sb-keys">Shortcuts</span>
        <kbd>?</kbd>
      </button>
    </footer>
  )
}
