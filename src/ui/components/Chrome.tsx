import { Component, useEffect, useRef, type ReactNode } from 'react'
import { Logo } from './Logo'
import { Icon } from '../icons'

export function Toast({ text, onDone }: { text: string; onDone: () => void }) {
  // The timer keys on the text alone. Including onDone restarted it on every
  // render — a toast stayed up for as long as the reviewer kept working.
  const done = useRef(onDone)
  done.current = onDone
  useEffect(() => {
    const t = setTimeout(() => done.current(), 2500)
    return () => clearTimeout(t)
  }, [text])
  // a failed write is told apart by more than its words: it carries the warning
  // mark; a hint about what to press next is neither a success nor a failure
  const kind = /^could not/i.test(text) ? 'error' : /^(no |nothing|that |this |press |every )|no longer in the change$/i.test(text) ? 'info' : 'done'
  const Glyph = kind === 'error' ? Icon.warning : kind === 'info' ? Icon.info : Icon.check
  // Announced, not just shown: submitting a review is the most consequential
  // action here and it must not be a pill that only sighted users catch.
  return (
    <div className={`notice is-${kind}`} role="status" aria-live="polite">
      <Glyph size={15} weight={kind === 'done' ? 'bold' : 'regular'} aria-hidden="true" />
      <span>{text}</span>
    </div>
  )
}

/** The shape of what is loading, not a spinner: the cards land where the bars were. */
export function DiffSkeleton() {
  return (
    <div className="skeleton" aria-busy="true" aria-label="Loading diff">
      {[42, 28, 36].map((rows, i) => (
        <div className="skel-file" key={i}>
          <div className="skel-head">
            <div className="skel-bar skel-badge" />
            <div className="skel-bar" style={{ width: `${rows}%` }} />
            <div className="skel-bar" style={{ width: 64, marginLeft: 'auto' }} />
            <div className="skel-bar" style={{ width: 72 }} />
          </div>
          <div className="skel-body">
            {[86, 64, 92, 48, 74].map((w, j) => (
              <div className="skel-row" key={j}>
                <div className="skel-bar skel-num" />
                <div className="skel-bar" style={{ width: `${w}%` }} />
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  )
}

/** The diff renderer throws on diffs it cannot pair up. Without this, one such
 *  file takes the whole review down; with it, you lose that card and nothing else. */
export class FileBoundary extends Component<{ name: string; children: ReactNode }, { err: Error | null }> {
  state = { err: null as Error | null }
  static getDerivedStateFromError = (err: Error) => ({ err })
  render() {
    if (!this.state.err) return this.props.children
    return (
      <div className="file" id={`file-${this.props.name}`}>
        <div className="file-collapsed file-broken">
          <Icon.warning size={15} aria-hidden="true" />
          <span className="mono">{this.props.name}</span>
          <span className="dim">could not be rendered: {this.state.err.message}</span>
        </div>
      </div>
    )
  }
}

/** Nothing to review is a normal outcome, not a failure. Say what happened and what moves next. */
export function Empty({ title, hint, children }: { title: string; hint?: string; children?: ReactNode }) {
  return (
    <div className="empty">
      <div className="empty-inner">
        <Logo size={40} />
        <strong>{title}</strong>
        {hint && <p>{hint}</p>}
        {children && <div className="empty-actions">{children}</div>}
      </div>
    </div>
  )
}
