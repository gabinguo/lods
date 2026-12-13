import { useEffect, useMemo, useState } from 'react'
import { useStored } from '../useStored'
import type { FileDiffMetadata } from '@pierre/diffs'
import type { Comment, Meta } from '../../types'
import { Logo } from './Logo'
import { FileIcon } from '../fileIcon'
import type { DiffStyle } from '../App'
import { ago } from '../ago'
import { diffStat } from '../diffStat'
import type { ThemeChoice } from './theme'

/** Which panel the side bar is showing. VS Code's activity bar model: one rail
 *  of icons, one panel at a time, instead of four stacked lists competing for
 *  the same 300px. */
export type View = 'files' | 'review' | 'comments'

interface Props {
  meta: Meta
  commit: string
  onCommit: (sha: string) => void
  files: FileDiffMetadata[]
  totalFiles: number
  active: string | null
  viewed: Set<string>
  /** files read part of the way: how many of their hunks are ticked */
  hunkProgress: Map<string, { done: number; total: number }>
  /** viewed once, then changed — listed as unviewed, but said out loud */
  changedSinceViewed: Set<string>
  comments: Comment[]
  /** Every comment on the repository, including ones this view cannot render. */
  allComments: Comment[]
  draftsTotal: number
  draftsHere: number
  onFile: (path: string) => void
  /** Jump the review to one comment thread. */
  onComment: (id: string) => void
  /** copy comments as a prompt for a coding agent: the ones given, or every unresolved one */
  onCopyForAgent: (picked?: Comment[]) => void
  diffStyle: DiffStyle
  onDiffStyle: (s: DiffStyle) => void
  theme: ThemeChoice
  onTheme: (t: ThemeChoice) => void
  allFolded: boolean
  onFoldAll: () => void
  onMarkReviewed: () => void
  onSubmitReview: () => void
  onBase: (base: string | null) => void
  filter: string
  onFilter: (f: string) => void
  /** set while the review scope leaves files out */
  scope: { shown: number; of: number } | null
  onScope: () => void
  onSettings: () => void
  view: View
  onView: (v: View) => void
  /** Whether the panel beside the rail is showing at all (⌘B, or clicking the
   *  icon of the panel already open). */
  sideOpen: boolean
  onSideOpen: (open: boolean) => void
}

const NEXT: Record<ThemeChoice, ThemeChoice> = { light: 'dark', dark: 'system', system: 'light' }
const THEME_LABEL: Record<ThemeChoice, string> = { light: 'Light', dark: 'Dark', system: 'Follows the system' }

/** One corner button that cycles. The glyph names the mode you are in, and the
 *  tooltip names the one you would get, so a single control still answers both. */
function ThemeToggle({ theme, onTheme }: { theme: ThemeChoice; onTheme: (t: ThemeChoice) => void }) {
  return (
    <button
      className="theme-toggle"
      onClick={() => onTheme(NEXT[theme])}
      title={`${THEME_LABEL[theme]}. Click for ${THEME_LABEL[NEXT[theme]].toLowerCase()}  ( t )`}
      aria-label={`Colour theme: ${THEME_LABEL[theme]}. Change`}
    >
      <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
        {theme === 'light' && (
          <>
            <circle cx="8" cy="8" r="3.1" />
            <path strokeLinecap="round" d="M8 1.1v1.5M8 13.4v1.5M14.9 8h-1.5M2.6 8H1.1M12.88 3.12l-1.06 1.06M4.18 11.82l-1.06 1.06M12.88 12.88l-1.06-1.06M4.18 4.18L3.12 3.12" />
          </>
        )}
        {theme === 'dark' && <path d="M13.4 9.7A5.8 5.8 0 0 1 6.3 2.6a5.85 5.85 0 1 0 7.1 7.1z" strokeLinejoin="round" />}
        {theme === 'system' && (
          <>
            <circle cx="8" cy="8" r="5.6" />
            <path d="M8 2.4a5.6 5.6 0 0 1 0 11.2z" fill="currentColor" stroke="none" />
          </>
        )}
      </svg>
    </button>
  )
}

const VIEWS: { id: View; label: string; hint: string; path: string }[] = [
  { id: 'files', label: 'Explorer', hint: 'Files in this review', path: 'M2.5 2.5h4l1.2 1.6h5.8v9.4H2.5z' },
  { id: 'review', label: 'Rounds', hint: 'Review rounds and commits', path: 'M5.2 3.4a1.7 1.7 0 1 1 0 3.4 1.7 1.7 0 0 1 0-3.4zm0 3.4v5.8m0 0a1.7 1.7 0 1 0 0 .1zM11 3.4a1.7 1.7 0 1 1 0 3.4 1.7 1.7 0 0 1 0-3.4zm0 3.4c0 2.6-2.2 2.6-5.8 3.4' },
  { id: 'comments', label: 'Comments', hint: 'Every comment on this repository', path: 'M2.6 3.2h10.8v7.2H7.4L4.4 13v-2.6H2.6z' },
]

function ActivityBar({
  view,
  onView,
  badge,
  open,
  theme,
  onTheme,
  onSettings,
}: {
  view: View
  onView: (v: View) => void
  badge: number
  open: boolean
  theme: ThemeChoice
  onTheme: (t: ThemeChoice) => void
  onSettings: () => void
}) {
  return (
    <nav className="activity-bar" aria-label="Side bar panels">
      {VIEWS.map((v) => (
        <button
          key={v.id}
          className={open && view === v.id ? 'on' : ''}
          onClick={() => onView(v.id)}
          title={`${v.label} — ${v.hint}  ( ⌘B hides the panel )`}
          aria-label={v.label}
          aria-expanded={open && view === v.id}
        >
          <svg width="22" height="22" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.2" strokeLinejoin="round" aria-hidden="true">
            <path d={v.path} />
          </svg>
          {v.id === 'comments' && badge > 0 && <span className="act-badge">{badge > 99 ? '99+' : badge}</span>}
        </button>
      ))}
      {/* Appearance and settings live at the foot of the rail, where the editor
          keeps its own manage gear, rather than competing with the repo name. */}
      <div className="act-foot">
        <ThemeToggle theme={theme} onTheme={onTheme} />
        <button onClick={onSettings} title="Settings  ( , )" aria-label="Settings">
          <svg width="20" height="20" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3" aria-hidden="true">
            <circle cx="8" cy="8" r="2.3" />
            <path
              strokeLinejoin="round"
              d="M12.9 9.8a1.1 1.1 0 0 0 .22 1.21l.04.04a1.33 1.33 0 1 1-1.89 1.89l-.04-.04a1.1 1.1 0 0 0-1.21-.22 1.1 1.1 0 0 0-.67 1v.11a1.33 1.33 0 1 1-2.67 0v-.06a1.1 1.1 0 0 0-.72-1 1.1 1.1 0 0 0-1.21.22l-.04.04a1.33 1.33 0 1 1-1.89-1.89l.04-.04a1.1 1.1 0 0 0 .22-1.21 1.1 1.1 0 0 0-1-.67h-.11a1.33 1.33 0 1 1 0-2.67h.06a1.1 1.1 0 0 0 1-.72 1.1 1.1 0 0 0-.22-1.21l-.04-.04a1.33 1.33 0 1 1 1.89-1.89l.04.04a1.1 1.1 0 0 0 1.21.22h.05a1.1 1.1 0 0 0 .67-1v-.11a1.33 1.33 0 0 1 2.67 0v.06a1.1 1.1 0 0 0 .67 1 1.1 1.1 0 0 0 1.21-.22l.04-.04a1.33 1.33 0 1 1 1.89 1.89l-.04.04a1.1 1.1 0 0 0-.22 1.21v.05a1.1 1.1 0 0 0 1 .67h.11a1.33 1.33 0 0 1 0 2.67h-.06a1.1 1.1 0 0 0-1 .67z"
            />
          </svg>
        </button>
      </div>
    </nav>
  )
}

interface Node {
  dir: string
  files: FileDiffMetadata[]
}

/** Group files by directory so long shared prefixes are written once. */
function group(files: FileDiffMetadata[]): Node[] {
  const map = new Map<string, FileDiffMetadata[]>()
  for (const f of files) {
    const i = f.name.lastIndexOf('/')
    const dir = i === -1 ? '' : f.name.slice(0, i)
    map.set(dir, [...(map.get(dir) ?? []), f])
  }
  return [...map.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([dir, files]) => ({ dir, files }))
}

export function Sidebar(p: Props) {
  const { meta, commit, files, viewed, changedSinceViewed, comments, active, view } = p
  const [pickBase, setPickBase] = useState(false)
  const [shut, setShut] = useState<Set<string>>(new Set())
  // keep the current file's row on screen as the diff scrolls past it
  useEffect(() => {
    document.querySelector('.sidebar li.file-row[aria-current="true"]')?.scrollIntoView({ block: 'nearest' })
  }, [active])
  // Which of them this view can actually put on a row, so the list can say so
  // rather than letting the reviewer click into a toast.
  // The comments panel shows one side of the review at a time: what still needs
  // an answer, or what is settled. Mixed, the settled ones bury the open ones.
  const [showing, setShowing] = useState<'open' | 'resolved'>('open')
  const openCount = useMemo(() => p.allComments.filter((c) => c.status !== 'resolved').length, [p.allComments])
  // by file, then by line: the order the diff is read in
  const listed = useMemo(() => {
    const byFile = new Map<string, Comment[]>()
    for (const c of p.allComments) {
      if ((c.status === 'resolved') !== (showing === 'resolved')) continue
      byFile.set(c.filePath, [...(byFile.get(c.filePath) ?? []), c])
    }
    return [...byFile].sort(([a], [b]) => a.localeCompare(b)).map(([path, list]) => ({ path, list: list.sort((a, b) => a.lineNumber - b.lineNumber) }))
  }, [p.allComments, showing])
  const here = useMemo(() => new Set(comments.map((c) => c.id)), [comments])
  const nodes = useMemo(() => group(files), [files])
  // Only files in the current view can be viewed, so the denominator is honest.
  const viewedHere = files.filter((f) => viewed.has(f.name)).length
  const changedHere = files.filter((f) => changedSinceViewed.has(f.name)).length
  const rounds = meta.patchsets

  return (
    <>
    <ActivityBar
      view={view}
      // Clicking the panel you are already in closes it, the way the editor's
      // own rail behaves; clicking any other icon opens that one.
      onView={(v) => (v === view && p.sideOpen ? p.onSideOpen(false) : (p.onView(v), p.onSideOpen(true)))}
      badge={p.allComments.length}
      open={p.sideOpen}
      theme={p.theme}
      onTheme={p.onTheme}
      onSettings={p.onSettings}
    />
    {p.sideOpen && (
    <aside className="sidebar">
      <header>
        {/* Logo and repo name are the title of the page; the branch and its base
            are the status bar's line, and printing them twice cost the header a
            row it now gives to the layout switch. */}
        <div className="repo">
          <Logo />
          <strong title={meta.repoName}>{meta.repoName}</strong>
          {/* Both options on screen, the current one lit: a lone toggle labelled with
              its own state cannot say whether that state is what you have or what you get. */}
          <div className="segmented" role="group" aria-label="diff layout">
            {(['split', 'unified'] as const).map((s) => (
              <button
                key={s}
                className={p.diffStyle === s ? 'on' : ''}
                aria-pressed={p.diffStyle === s}
                onClick={() => p.onDiffStyle(s)}
                title={`Show the diff ${s === 'split' ? 'side by side' : 'as one column'}  (s)`}
              >
                {s}
              </button>
            ))}
          </div>
        </div>
        {p.draftsTotal > p.draftsHere && (
          <p className="panel-empty dim">{p.draftsTotal - p.draftsHere} draft comment(s) sit in other views.</p>
        )}
      </header>

      {view === 'review' && (
      <section>
        <h3>Review</h3>
        <ul>
          <li
            className={commit === 'all' ? 'active' : ''}
            onClick={() => p.onCommit('all')}
            onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), p.onCommit('all'))}
            tabIndex={0}
            role="button"
            aria-current={commit === 'all' ? 'true' : undefined}
          >
            <span className="mono dim">all</span>
            <span className="name">{meta.base ? `${meta.base} → working tree` : 'HEAD → working tree'}</span>
            <button className="mini" onClick={(e) => { e.stopPropagation(); setPickBase((v) => !v) }} title="Change what you are reviewing">
              Base
            </button>
          </li>
          {pickBase && (
            <li className="picker">
              <select
                value={meta.base ?? ''}
                onChange={(e) => {
                  p.onBase(e.target.value || null)
                  setPickBase(false)
                }}
              >
                <option value="">working tree only (HEAD)</option>
                {/* a base typed on the command line (a sha, HEAD~3, a range) is in no list of refs:
                    without its own option the picker would show "working tree only" while reviewing something else */}
                {meta.base && !meta.refs.includes(meta.base) && <option value={meta.base}>since {meta.base}</option>}
                {meta.refs.map((r) => (
                  <option key={r} value={r}>since {r}</option>
                ))}
              </select>
            </li>
          )}
          {meta.baseError && <li className="warn">{meta.baseError}</li>}
          {rounds.length === 0 && (
            <li className="disabled" title="press m to mark the current state as reviewed">
              <span className="mono dim">since</span>
              <span className="name">no review rounds yet</span>
              <button className="mini" onClick={(e) => { e.stopPropagation(); p.onMarkReviewed() }} title="Mark the current state as a review round  (m)">Mark round</button>
            </li>
          )}
          {rounds.map((r, i) => (
            <li
              key={r.n}
              className={commit === `since:${r.n}` ? 'active' : ''}
              onClick={() => p.onCommit(`since:${r.n}`)}
              onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), p.onCommit(`since:${r.n}`))}
              tabIndex={0}
              role="button"
              aria-current={commit === `since:${r.n}` ? 'true' : undefined}
              title={new Date(r.at).toLocaleString()}
            >
              <span className="mono dim">since {r.n}</span>
              <span className="name">{i === rounds.length - 1 ? 'latest round' : `round ${r.n}`} · {ago(r.at)}</span>
              {i === rounds.length - 1 && (
                <button className="mini" onClick={(e) => { e.stopPropagation(); p.onMarkReviewed() }} title="Mark the current state as a review round  (m)">Mark round</button>
              )}
            </li>
          ))}
        </ul>
      </section>
      )}

      {view === 'review' && meta.commits.length > 0 && (
        <section>
          <h3>Commits</h3>
          <ul>
            {meta.commits.map((c) => (
              <li
                key={c.sha}
                className={commit === c.sha ? 'active' : ''}
                onClick={() => p.onCommit(c.sha)}
                onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), p.onCommit(c.sha))}
                tabIndex={0}
                role="button"
                aria-current={commit === c.sha ? 'true' : undefined}
                title={`${c.author} · ${new Date(c.date).toLocaleString()}`}
              >
                <span className="mono dim">{c.short}</span>
                <span className="name">{c.subject}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {view === 'comments' && (
        <section className="all-comments">
          <h3 className="files-head">
            <span>Comments</span>
            {openCount > 0 && (
              <button onClick={() => p.onCopyForAgent()} title="Copy every unresolved comment as a Markdown prompt for a coding agent">
                Copy open for AI
              </button>
            )}
          </h3>
          {p.allComments.length === 0 && <p className="panel-empty dim">No comments yet. Press <kbd>c</kbd> on a line to write one.</p>}
          {p.allComments.length > 0 && (
            <>
              <div className="comment-filter">
                <div className="segmented" role="group" aria-label="which comments to list">
                  {(['open', 'resolved'] as const).map((k) => (
                    <button key={k} className={showing === k ? 'on' : ''} aria-pressed={showing === k} onClick={() => setShowing(k)}>
                      {k === 'open' ? `Open ${openCount}` : `Resolved ${p.allComments.length - openCount}`}
                    </button>
                  ))}
                </div>
              </div>
              {listed.length === 0 && (
                <p className="panel-empty dim">{showing === 'open' ? 'Nothing open. Every comment is resolved.' : 'No resolved comments yet.'}</p>
              )}
              {listed.map(({ path, list }) => (
                <div key={path} className="comment-group">
                  <div className="comment-file mono" title={path}>
                    <span className="path">{path}</span>
                    <span>{list.length}</span>
                  </div>
                  <ul className="comment-list">
                    {list.map((c) => (
                      <li
                        key={c.id}
                        onClick={() => p.onComment(c.id)}
                        onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), p.onComment(c.id))}
                        tabIndex={0}
                        role="button"
                        title={c.body}
                        className={here.has(c.id) ? '' : 'elsewhere'}
                      >
                        {/* the comment itself leads: it is what tells two rows apart, and the line number is not */}
                        <span className="preview">{c.body}</span>
                        <span className="where">
                          <span className="mono">{c.lineNumber === 0 ? 'whole file' : c.startLine ? `lines ${c.startLine}–${c.lineNumber}` : `line ${c.lineNumber}`}</span>
                          {c.replies.length > 0 && <> · {c.replies.length} {c.replies.length === 1 ? 'reply' : 'replies'}</>}
                          {' · '}{ago(c.createdAt)}
                          {c.status === 'draft' && <span className="tag draft-tag">draft</span>}
                          {!here.has(c.id) && <span className="tag">other view</span>}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </>
          )}
        </section>
      )}

      {view === 'files' && (
      <section className="files">
        <h3 className="files-head">
          <span>
            Files <span className="dim">{viewedHere} of {files.length} viewed</span>
            {changedHere > 0 && (
              <span className="dim changed-note" title="Viewed earlier, changed since — read them again">
                {' · '}{changedHere} changed
              </span>
            )}
          </span>
          <button className="mini" onClick={p.onFoldAll} title={`${p.allFolded ? 'Expand' : 'Collapse'} every file  (a)`}>{p.allFolded ? 'Expand all' : 'Collapse all'}</button>
        </h3>
        <div className="filter-row">
          <input
            className="file-filter"
            aria-label="Filter files by path"
            placeholder="Filter files  ( / )"
            value={p.filter}
            onChange={(e) => p.onFilter(e.target.value)}
            onKeyDown={(e) => e.key === 'Escape' && (e.currentTarget.blur(), p.onFilter(''))}
          />
          <button
            className={`mini${p.scope ? ' scope-on' : ''}`}
            onClick={p.onScope}
            title="Choose which folders are in the review  ( o )"
          >
            {p.scope ? `Scope ${p.scope.shown}/${p.scope.of}` : 'Scope'}
          </button>
          {p.filter && (
            <button className="mini" onClick={() => p.onFilter('')} title="Clear the filter">
              {files.length}/{p.totalFiles} ✕
            </button>
          )}
        </div>
        {nodes.map((node) => (
          <div key={node.dir} className="dirgroup">
            {node.dir && (
              <button
                className="dirname"
                title={node.dir}
                aria-expanded={!shut.has(node.dir)}
                onClick={() =>
                  setShut((prev) => {
                    const next = new Set(prev)
                    next.has(node.dir) ? next.delete(node.dir) : next.add(node.dir)
                    return next
                  })
                }
              >
                <svg className={`chev ${shut.has(node.dir) ? 'shut' : ''}`} width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M6 4l4 4-4 4" />
                </svg>
                <span className="mono">{node.dir}</span>
                <span className="dim">{node.files.length}</span>
              </button>
            )}
            <ul hidden={shut.has(node.dir)}>
              {node.files.map((f) => {
                const own = comments.filter((c) => c.filePath === f.name)
                const n = own.length
                const { add, del } = diffStat(f)
                return (
                  <li
                    key={f.name}
                    className={`file-row ${f.name === active ? 'active' : ''} ${viewed.has(f.name) ? 'viewed' : ''} ${changedSinceViewed.has(f.name) ? 'changed-since' : ''}`}
                    onClick={() => p.onFile(f.name)}
                    onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), p.onFile(f.name))}
                    tabIndex={0}
                    role="button"
                    aria-current={f.name === active ? 'true' : undefined}
                    title={f.name}
                  >
                    <FileIcon path={f.name} />
                    <span className="name">{node.dir ? f.name.slice(node.dir.length + 1) : f.name}</span>
                    {p.hunkProgress.has(f.name) && (
                      <span className="hunks-part" title={`${p.hunkProgress.get(f.name)!.done} of ${p.hunkProgress.get(f.name)!.total} hunks viewed`}>
                        {p.hunkProgress.get(f.name)!.done}/{p.hunkProgress.get(f.name)!.total}
                      </span>
                    )}
                    {changedSinceViewed.has(f.name) && (
                      <span className="restale" title="You viewed this file, then it changed. It needs another read." aria-label="changed since you viewed it">●</span>
                    )}
                    <span className={`type type-${f.type}`} title={f.type}>{f.type[0].toUpperCase()}</span>
                    {n > 0 && (
                      <button
                        className="badge"
                        title={`Jump to the first of ${n} comment${n > 1 ? 's' : ''}  (] / [ to walk them)`}
                        onClick={(e) => {
                          e.stopPropagation()
                          p.onComment(own.sort((a, b) => a.lineNumber - b.lineNumber)[0].id)
                        }}
                      >
                        {n}
                      </button>
                    )}
                    <span className="delta mono">
                      {add > 0 && <span className="add">+{add}</span>}
                      {del > 0 && <span className="del">−{del}</span>}
                    </span>
                  </li>
                )
              })}
            </ul>
          </div>
        ))}
      </section>
      )}
      <footer className="dim"><kbd>⌘P</kbd> file · <kbd>⌘⇧P</kbd> commands · <kbd>?</kbd> keys</footer>
    </aside>
    )}
    </>
  )
}
