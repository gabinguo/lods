import type { ReactNode } from 'react'
import type { Blame, Commit, Meta } from '../../types'
import { ago } from '../ago'
import { Icon } from '../icons'
import { IconButton } from './ui'

interface Props {
  meta: Meta
  /** the server stopped answering: the review on screen is a snapshot */
  offline: boolean
  /** files with a tick the server has not taken yet */
  unsaved: number
  /** why the diff on screen no longer follows the worktree */
  diffError: string | null
  /** no file is on the page: there is nothing to step through or to mark viewed */
  empty: boolean
  /** git blame of the line the cursor is on */
  blame: (Blame & { line: number }) | null
  /** which hunk of the file the cursor is in, from 1; 0 when in none */
  hunk: number
  /** null while the file is held back or too large to show */
  hunks: number | null
  onHunk: (d: 1 | -1) => void
  viewed: boolean
  /** the file the main button would open; null when this is the last one left */
  next: string | null
  /** the commit it would open instead, after the last file of one */
  nextCommit: Commit | null
  /** viewed or not, press it and the review moves on */
  onForward: () => void
  onUnview: () => void
}

function Alert({ icon: Glyph = Icon.warning, title, children }: { icon?: typeof Icon.warning; title: string; children: ReactNode }) {
  return (
    <span className="ab-alert" role="status" title={title}>
      <Glyph size={13} aria-hidden="true" />
      {children}
    </span>
  )
}

/**
 * the foot of the page: where the cursor is in this file on the left, and the
 * one step that moves the review on at the right. Reading a file, pressing the
 * button and reading the next is the whole loop, so it never leaves its place.
 */
export function ActionBar(p: Props) {
  const name = p.next?.split('/').pop()
  const waiting = `${p.unsaved} change${p.unsaved === 1 ? '' : 's'} not saved`
  const step = name ? 'next file' : p.nextCommit ? 'next commit' : 'finish review'
  return (
    <footer className="action-bar">
      {!p.empty && (
        <>
          <IconButton icon={Icon.arrowUp} label="Previous change  (p)" onClick={() => p.onHunk(-1)} />
          <IconButton icon={Icon.arrowDown} label="Next change  (n)" onClick={() => p.onHunk(1)} />
          <span className="ab-hunk">{p.hunks !== null && (p.hunk ? `Hunk ${p.hunk} of ${p.hunks}` : p.hunks ? `${p.hunks} hunk${p.hunks === 1 ? '' : 's'}` : 'No text changes')}</span>
        </>
      )}
      {p.offline ? (
        <Alert icon={Icon.offline} title="The lods server is not answering. Files you mark viewed are saved when it is back, if this page stays open.">
          Server not answering{p.unsaved > 0 && `, ${waiting}`}
        </Alert>
      ) : p.meta.stale !== false ? (
        <Alert title="lods was rebuilt after this server started, so the page is newer than the server. Stop lods and start it again, or what the new page saves is lost.">
          Restart lods: server is out of date
        </Alert>
      ) : p.unsaved > 0 ? (
        <Alert title="The server could not save what you viewed. It is tried again every few seconds; do not close this page until it works.">{waiting}</Alert>
      ) : (
        p.diffError && <Alert title={`What is on the page may be out of date: ${p.diffError}`}>This diff stopped updating</Alert>
      )}
      <span className="ab-mid">
        {p.blame && (
          <span
            className="ab-blame"
            title={p.blame.uncommitted ? `line ${p.blame.line}: not committed yet` : `line ${p.blame.line}: ${p.blame.sha.slice(0, 8)} · ${p.blame.author} · ${new Date(p.blame.time * 1000).toLocaleString()}\n${p.blame.summary}`}
          >
            {p.blame.uncommitted ? `Line ${p.blame.line} is not committed yet` : `${p.blame.author}, ${ago(p.blame.time * 1000)} · ${p.blame.summary}`}
          </span>
        )}
      </span>
      {!p.empty && name && (
        <span className="ab-next" title={p.next!}>
          Next: <b>{name}</b>
        </span>
      )}
      {p.nextCommit && (
        <span className="ab-next" title={`${p.nextCommit.short} ${p.nextCommit.subject}`}>
          Next: <b><span className="mono">{p.nextCommit.short}</span> {p.nextCommit.subject}</b>
        </span>
      )}
      {!p.empty && p.viewed && (
        <button type="button" className="ghost ab-viewed" onClick={p.onUnview} title="Viewed. Click to take the tick away  (v)">
          <Icon.viewed size={15} weight="fill" aria-hidden="true" />
          Viewed
        </button>
      )}
      {/* a commit with nothing in it is still read by moving past it */}
      {(!p.empty || p.nextCommit) && (
        <button type="button" className="primary ab-go" onClick={p.onForward}>
          {!p.viewed && <Icon.check size={15} weight="bold" aria-hidden="true" />}
          {p.viewed ? step[0].toUpperCase() + step.slice(1) : `Viewed, ${step}`}
          <kbd>{p.viewed ? 'u' : 'v'}</kbd>
        </button>
      )}
    </footer>
  )
}
