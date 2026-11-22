import { Component, useEffect, useRef, type ReactNode } from 'react'
import { Logo } from './Logo'

export function Toast({ text, onDone }: { text: string; onDone: () => void }) {
  // The timer keys on the text alone. Including onDone restarted it on every
  // render — a toast stayed up for as long as the reviewer kept working.
  const done = useRef(onDone)
  done.current = onDone
  useEffect(() => {
    const t = setTimeout(() => done.current(), 2500)
    return () => clearTimeout(t)
  }, [text])
  // Announced, not just shown: submitting a review is the most consequential
  // action here and it must not be a pill that only sighted users catch.
  return <div className="notice" role="status" aria-live="polite">{text}</div>
}

/** The shape of what is loading, not a spinner: the cards land where the bars were. */
export function DiffSkeleton() {
  return (
    <div className="skeleton" aria-busy="true" aria-label="Loading diff">
      {[42, 28, 36].map((rows, i) => (
        <div className="skel-file" key={i}>
          <div className="skel-head">
            <div className="skel-bar" style={{ width: `${rows}%` }} />
            <div className="skel-bar" style={{ width: 48, marginLeft: 'auto' }} />
          </div>
          <div className="skel-body">
            {[86, 64, 92, 48, 74].map((w, j) => (
              <div className="skel-bar" style={{ width: `${w}%` }} key={j} />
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
        <div className="file-collapsed">
          <span className="mono">{this.props.name}</span>
          <span className="dim">could not be rendered: {this.state.err.message}</span>
        </div>
      </div>
    )
  }
}

/** Nothing to review is a normal outcome, not a failure. Say what happened and what moves next. */
export function Empty({ title, hint }: { title: string; hint?: string }) {
  return (
    <div className="empty">
      <div className="empty-inner">
        <Logo size={34} />
        <strong>{title}</strong>
        {hint && <p>{hint}</p>}
      </div>
    </div>
  )
}
