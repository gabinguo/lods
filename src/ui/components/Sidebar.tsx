import { useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from 'react'
import type { FileDiffMetadata } from '@pierre/diffs'
import type { Comment, Meta } from '../../types'
import { FileIcon } from '../fileIcon'
import type { DiffStyle } from '../App'
import { ago } from '../ago'
import { diffStat } from '../diffStat'
import { Icon } from '../icons'
import type { ThemeChoice } from './theme'
import { CommentCount, DiffStat, IconButton, ProgressRing, StatusBadge } from './ui'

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
  /** no longer read here: the review bar carries the layout switch */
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
const THEME_ICON: Record<ThemeChoice, typeof Icon.themeSystem> = { light: Icon.themeLight, dark: Icon.themeDark, system: Icon.themeSystem }

/** One corner button that cycles. The glyph names the mode you are in, and the
 *  tooltip names the one you would get, so a single control still answers both. */
function ThemeToggle({ theme, onTheme }: { theme: ThemeChoice; onTheme: (t: ThemeChoice) => void }) {
  const Glyph = THEME_ICON[theme]
  return (
    <button
      className="theme-toggle"
      onClick={() => onTheme(NEXT[theme])}
      title={`${THEME_LABEL[theme]}. Click for ${THEME_LABEL[NEXT[theme]].toLowerCase()}  ( t )`}
      aria-label={`Colour theme: ${THEME_LABEL[theme]}. Change`}
    >
      <Glyph size={18} aria-hidden="true" />
    </button>
  )
}

const VIEWS: { id: View; label: string; hint: string; icon: typeof Icon.explorer }[] = [
  { id: 'files', label: 'Explorer', hint: 'Files in this review', icon: Icon.explorer },
  { id: 'review', label: 'Rounds', hint: 'Review rounds and commits', icon: Icon.rounds },
  { id: 'comments', label: 'Comments', hint: 'Every comment on this repository', icon: Icon.comments },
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
      {VIEWS.map(({ id, label, hint, icon: Glyph }) => (
        <button
          key={id}
          className={open && view === id ? 'on' : ''}
          onClick={() => onView(id)}
          title={`${label} — ${hint}  ( ⌘B hides the panel )`}
          aria-label={label}
          aria-expanded={open && view === id}
        >
          <Glyph size={20} aria-hidden="true" />
          {id === 'comments' && badge > 0 && <span className="act-badge">{badge > 99 ? '99+' : badge}</span>}
        </button>
      ))}
      {/* Appearance and settings live at the foot of the rail, where the editor
          keeps its own manage gear, rather than competing with the repo name. */}
      <div className="act-foot">
        <ThemeToggle theme={theme} onTheme={onTheme} />
        <button onClick={onSettings} title="Settings  ( , )" aria-label="Settings">
          <Icon.settings size={20} aria-hidden="true" />
        </button>
      </div>
    </nav>
  )
}

/** the row every panel opens with: what it lists, how many, and its own tools */
function PanelHead({ title, count, children }: { title: string; count?: number; children?: ReactNode }) {
  return (
    <div className="side-head">
      <h2 className="side-title">{title}</h2>
      {/* nothing is not a count worth printing: the empty list under it says so in words */}
      {!!count && <span className="side-count mono">{count}</span>}
      <span className="side-tools">{children}</span>
    </div>
  )
}

/** an empty list says why it is empty, under the picture of what would be there */
function Empty({ icon: Glyph, children }: { icon: typeof Icon.comment; children: ReactNode }) {
  return (
    <div className="side-empty">
      <Glyph size={20} aria-hidden="true" />
      <p>{children}</p>
    </div>
  )
}

/** a row that acts as a button answers Enter and Space, but not when they land
 *  on a control inside it: taking them there would cancel that control's click */
const activate = (run: () => void) => (e: KeyboardEvent<HTMLElement>) => {
  if (e.target !== e.currentTarget || (e.key !== 'Enter' && e.key !== ' ')) return
  e.preventDefault()
  run()
}

const STATUS_ICON: Record<Comment['status'], typeof Icon.comment> = { open: Icon.comment, draft: Icon.draft, resolved: Icon.viewed }

/** a comment as one run of text for a two-line preview. Code spans keep their
 *  monospace, since they are often the very name the comment is about; the rest
 *  of the Markdown is read as plain words. */
function Preview({ text }: { text: string }) {
  const plain = text
    .replace(/```\w*/g, '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/(\*\*|__)(.+?)\1/g, '$2')
    .replace(/^\s{0,3}(#{1,6}|>|[-*+]|\d+\.)\s+/gm, '')
    .replace(/\s+/g, ' ')
    .trim()
  return <>{plain.split(/(`[^`]+`)/).map((s, i) => (i % 2 ? <code key={i}>{s.slice(1, -1)}</code> : s))}</>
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
  const filterRef = useRef<HTMLInputElement>(null)
  const [filterFocused, setFilterFocused] = useState(false)
  // keep the current file's row on screen as the diff scrolls past it
  useEffect(() => {
    document.querySelector('.sidebar li.file-row[aria-current="true"]')?.scrollIntoView({ block: 'nearest' })
  }, [active])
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
  // Which of them this view can actually put on a row, so the list can say so
  // rather than letting the reviewer click into a toast.
  const here = useMemo(() => new Set(comments.map((c) => c.id)), [comments])
  // each file's own comments, first line first, for the count on its row
  const ownComments = useMemo(() => {
    const m = new Map<string, Comment[]>()
    for (const c of comments) m.set(c.filePath, [...(m.get(c.filePath) ?? []), c])
    for (const list of m.values()) list.sort((a, b) => a.lineNumber - b.lineNumber)
    return m
  }, [comments])
  const nodes = useMemo(() => group(files), [files])
  const stats = useMemo(() => new Map(files.map((f) => [f.name, diffStat(f)])), [files])
  // the count column is as wide as the widest count in the list, not as wide as
  // a count could ever be: the comment counts beside it still line up, without
  // a gap held open for a size no file here has. Sized in the counts' own
  // monospace, plus the dot that marks a file changed since it was viewed.
  const statWidth = useMemo(() => {
    let widest = { ch: 2, px: 0, est: 0 }
    for (const f of files) {
      const { add, del } = stats.get(f.name)!
      const ch = (add > 0 || del === 0 ? String(add).length + 1 : 0) + (del > 0 ? String(del).length + 1 : 0)
      const px = (add > 0 && del > 0 ? 4 : 0) + (changedSinceViewed.has(f.name) ? 12 : 0)
      // a ch of 11px monospace is about 6.6px: close enough to pick the widest row
      const est = ch * 6.6 + px
      if (est > widest.est) widest = { ch, px, est }
    }
    return `calc(${widest.ch}ch + ${widest.px}px)`
  }, [files, stats, changedSinceViewed])
  const changedHere = files.filter((f) => changedSinceViewed.has(f.name)).length
  const rounds = meta.patchsets
  const base = meta.base ?? 'HEAD'
  const draftsElsewhere = p.draftsTotal - p.draftsHere

  const selectTab = (k: 'open' | 'resolved') => {
    setShowing(k)
    document.getElementById(`comments-tab-${k}`)?.focus()
  }
  // a tab list is one stop for Tab; the arrows move between its tabs
  const onTabKey = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') selectTab(showing === 'open' ? 'resolved' : 'open')
    else if (e.key === 'Home') selectTab('open')
    else if (e.key === 'End') selectTab('resolved')
    else return
    e.preventDefault()
  }

  const draftNote = draftsElsewhere > 0 && (
    <p className="side-note">
      <Icon.draft size={12} className="note-draft" aria-hidden="true" />
      {draftsElsewhere === 1 ? '1 draft comment sits in another view' : `${draftsElsewhere} draft comments sit in other views`}
    </p>
  )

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
      {view === 'files' && (
      <section className="side-panel side-files">
        <PanelHead title="Files" count={p.totalFiles}>
          <IconButton
            icon={Icon.scope}
            active={!!p.scope}
            weight={p.scope ? 'fill' : undefined}
            label={p.scope ? `Review scope: ${p.scope.shown} of ${p.scope.of} files (o)` : 'Choose which folders are in the review (o)'}
            onClick={p.onScope}
          />
          <IconButton
            icon={p.allFolded ? Icon.expandAll : Icon.collapseAll}
            label={`${p.allFolded ? 'Expand' : 'Collapse'} every file (a)`}
            onClick={p.onFoldAll}
          />
        </PanelHead>
        {changedHere > 0 && (
          <p className="side-note changed-note" title="Viewed earlier, changed since. Read them again.">
            <span className="restale" aria-hidden="true" />
            {changedHere} changed since viewed
          </p>
        )}
        {draftNote}
        <label className="side-filter">
          <Icon.search size={14} aria-hidden="true" />
          <input
            ref={filterRef}
            className="file-filter"
            aria-label="Filter files by path"
            placeholder="Filter files"
            value={p.filter}
            onChange={(e) => p.onFilter(e.target.value)}
            onFocus={() => setFilterFocused(true)}
            onBlur={() => setFilterFocused(false)}
            onKeyDown={(e) => e.key === 'Escape' && (e.currentTarget.blur(), p.onFilter(''))}
          />
          {p.filter ? (
            <>
              <span className="side-filter-count mono">{files.length} of {p.totalFiles}</span>
              <IconButton
                icon={Icon.close}
                size={14}
                className="sm"
                label="Clear the filter"
                onClick={() => {
                  p.onFilter('')
                  filterRef.current?.focus()
                }}
              />
            </>
          ) : (
            !filterFocused && <kbd aria-hidden="true">/</kbd>
          )}
        </label>
        <div className="side-body" style={{ '--stat-w': statWidth } as CSSProperties}>
          {files.length === 0 && (
            <p className="side-quiet">
              {p.filter ? 'No file matches the filter.' : p.scope ? 'Nothing in the review scope.' : 'No changed files in this view.'}
            </p>
          )}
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
                  {shut.has(node.dir) ? <Icon.caretRight size={12} aria-hidden="true" /> : <Icon.caretDown size={12} aria-hidden="true" />}
                  <span className="mono dir-path">{node.dir}</span>
                  <span className="mono dir-count">{node.files.length}</span>
                </button>
              )}
              <ul hidden={shut.has(node.dir)}>
                {node.files.map((f) => {
                  const own = ownComments.get(f.name) ?? []
                  const n = own.length
                  const { add, del } = stats.get(f.name)!
                  const part = p.hunkProgress.get(f.name)
                  const isViewed = viewed.has(f.name)
                  return (
                    <li
                      key={f.name}
                      // is-viewed, not viewed: the file card's own .viewed and .changed-since are global
                      className={`file-row ${f.name === active ? 'active' : ''} ${isViewed ? 'is-viewed' : ''} ${changedSinceViewed.has(f.name) ? 'is-changed' : ''}`}
                      onClick={() => p.onFile(f.name)}
                      onKeyDown={activate(() => p.onFile(f.name))}
                      tabIndex={0}
                      role="button"
                      aria-current={f.name === active ? 'true' : undefined}
                      title={f.name}
                    >
                      {/* one glyph says how far you are with the file: not opened, part read, done */}
                      <span className="row-glyph">
                        {isViewed ? (
                          <Icon.viewed size={16} weight="fill" className="viewed-mark" role="img" alt="Viewed" />
                        ) : part ? (
                          <span title={`${part.done} of ${part.total} hunks viewed`}>
                            <ProgressRing done={part.done} total={part.total} label={`${part.done} of ${part.total} hunks viewed`} />
                          </span>
                        ) : (
                          <FileIcon path={f.name} />
                        )}
                      </span>
                      <span className="name">{node.dir ? f.name.slice(node.dir.length + 1) : f.name}</span>
                      {n > 0 && (
                        <CommentCount
                          n={n}
                          title={`Jump to the first of ${n} comment${n > 1 ? 's' : ''}  (] / [ to walk them)`}
                          onClick={(e) => {
                            e.stopPropagation()
                            p.onComment(own[0].id)
                          }}
                        />
                      )}
                      <span className="row-stat">
                        {changedSinceViewed.has(f.name) && (
                          <span className="restale" role="img" title="You viewed this file, then it changed. It needs another read." aria-label="changed since you viewed it" />
                        )}
                        <DiffStat add={add} del={del} />
                      </span>
                      <StatusBadge type={f.type} />
                    </li>
                  )
                })}
              </ul>
            </div>
          ))}
        </div>
      </section>
      )}

      {view === 'review' && (
      <section className="side-panel side-rounds">
        <PanelHead title="Rounds">
          <button type="button" className="side-btn" onClick={p.onMarkReviewed} title="Mark the current state as a review round (m)">
            <Icon.round size={14} aria-hidden="true" />
            Mark round
          </button>
        </PanelHead>
        {draftNote}
        <div className="side-body">
          <h3 className="side-label">View</h3>
          <ul className="row-list">
            <li
              className={`round-row ${commit === 'all' ? 'on' : ''}`}
              onClick={() => p.onCommit('all')}
              onKeyDown={activate(() => p.onCommit('all'))}
              tabIndex={0}
              role="button"
              aria-current={commit === 'all' ? 'true' : undefined}
              title={`${base} → ${meta.branch} and the working tree`}
            >
              <Icon.explorer size={16} className="row-icon" aria-hidden="true" />
              <span className="row-text">
                <span className="row-title">All changes</span>
                <span className="row-sub">{base} → {meta.branch} and the working tree</span>
              </span>
              <button
                type="button"
                className="row-link"
                aria-expanded={pickBase}
                onClick={(e) => {
                  e.stopPropagation()
                  setPickBase((v) => !v)
                }}
                title="Change what you are reviewing"
              >
                Base
              </button>
            </li>
            {pickBase && (
              <li className="picker">
                <select
                  aria-label="Review base"
                  autoFocus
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
            {meta.baseError && (
              <li className="warn">
                <Icon.warning size={14} aria-hidden="true" />
                <span>{meta.baseError}</span>
              </li>
            )}
            {rounds.length === 0 && (
              <li className="round-empty">
                No rounds yet. Press <kbd>m</kbd> to mark one.
              </li>
            )}
            {/* newest first, as the review bar's view menu lists them: the last round is the one you want next */}
            {[...rounds].reverse().map((r) => (
              <li
                key={r.n}
                className={`round-row ${commit === `since:${r.n}` ? 'on' : ''}`}
                onClick={() => p.onCommit(`since:${r.n}`)}
                onKeyDown={activate(() => p.onCommit(`since:${r.n}`))}
                tabIndex={0}
                role="button"
                aria-current={commit === `since:${r.n}` ? 'true' : undefined}
                title={new Date(r.at).toLocaleString()}
              >
                <Icon.round size={16} className="row-icon" aria-hidden="true" />
                <span className="row-text">
                  <span className="row-title">Since round {r.n}</span>
                  <span className="row-sub">{r.label ? `${r.label} · ` : ''}{ago(r.at)}</span>
                </span>
              </li>
            ))}
          </ul>
          {meta.commits.length > 0 && (
            <>
              <h3 className="side-label">Commits</h3>
              <ul className="row-list">
                {meta.commits.map((c) => (
                  <li
                    key={c.sha}
                    className={`commit-row ${commit === c.sha ? 'on' : ''}`}
                    onClick={() => p.onCommit(c.sha)}
                    onKeyDown={activate(() => p.onCommit(c.sha))}
                    tabIndex={0}
                    role="button"
                    aria-current={commit === c.sha ? 'true' : undefined}
                    title={`${c.author} · ${new Date(c.date).toLocaleString()}`}
                  >
                    <span className="sha mono">{c.short}</span>
                    <span className="row-text">
                      <span className="commit-subject">{c.subject}</span>
                      <span className="row-sub">{c.author} · {ago(c.date)}</span>
                    </span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      </section>
      )}

      {view === 'comments' && (
      <section className="side-panel side-comments">
        <PanelHead title="Comments" count={p.allComments.length}>
          {openCount > 0 && <IconButton icon={Icon.copy} label="Copy open comments for an agent" onClick={() => p.onCopyForAgent()} />}
        </PanelHead>
        {draftNote}
        {p.allComments.length === 0 && (
          <Empty icon={Icon.comments}>
            No comments yet. Press <kbd>c</kbd> on a line to write one.
          </Empty>
        )}
        {p.allComments.length > 0 && (
          <>
            <div className="side-tabs">
              <div className="segmented" role="tablist" aria-label="Which comments to list">
                {(['open', 'resolved'] as const).map((k) => (
                  <button
                    key={k}
                    id={`comments-tab-${k}`}
                    role="tab"
                    aria-selected={showing === k}
                    aria-controls="comments-tabpanel"
                    tabIndex={showing === k ? 0 : -1}
                    className={showing === k ? 'on' : ''}
                    onClick={() => setShowing(k)}
                    onKeyDown={onTabKey}
                  >
                    {k === 'open' ? 'Open' : 'Resolved'}
                    <span className="mono tab-count">{k === 'open' ? openCount : p.allComments.length - openCount}</span>
                  </button>
                ))}
              </div>
            </div>
            <div className="side-body" role="tabpanel" id="comments-tabpanel" aria-labelledby={`comments-tab-${showing}`}>
              {listed.length === 0 && (
                <Empty icon={showing === 'open' ? Icon.viewed : Icon.comment}>
                  {showing === 'open' ? 'Nothing open. Every comment is resolved.' : 'No resolved comments yet.'}
                </Empty>
              )}
              {listed.map(({ path, list }) => {
                const cut = path.lastIndexOf('/')
                return (
                  <div key={path} className="comment-group">
                    <div className="comment-file" title={path}>
                      <FileIcon path={path} />
                      <span className="cf-name">{path.slice(cut + 1)}</span>
                      <span className="cf-dir mono">{cut > 0 ? path.slice(0, cut) : ''}</span>
                      <span className="cf-count mono">{list.length}</span>
                    </div>
                    <ul className="comment-list">
                      {list.map((c) => {
                        const Status = STATUS_ICON[c.status]
                        return (
                          <li
                            key={c.id}
                            onClick={() => p.onComment(c.id)}
                            onKeyDown={activate(() => p.onComment(c.id))}
                            tabIndex={0}
                            role="button"
                            title={c.body}
                            className={here.has(c.id) ? '' : 'elsewhere'}
                          >
                            <Status size={15} className={`c-status ${c.status}`} aria-hidden="true" />
                            <span className="row-text">
                              {/* the comment itself leads: it is what tells two rows apart, and the line number is not */}
                              <span className="preview"><Preview text={c.body} /></span>
                              <span className="where">
                                {c.lineNumber === 0 ? 'whole file' : c.startLine ? `lines ${c.startLine}–${c.lineNumber}` : `line ${c.lineNumber}`}
                                {c.replies.length > 0 && <> · {c.replies.length} {c.replies.length === 1 ? 'reply' : 'replies'}</>}
                                {' · '}{ago(c.createdAt)}
                                {c.status === 'draft' && <span className="c-tag draft">draft</span>}
                                {!here.has(c.id) && <span className="c-tag">other view</span>}
                              </span>
                            </span>
                          </li>
                        )
                      })}
                    </ul>
                  </div>
                )
              })}
            </div>
          </>
        )}
      </section>
      )}
      <footer className="side-keys">
        <span><kbd>⌘P</kbd>Go to file</span>
        <span><kbd>⌘⇧P</kbd>Commands</span>
        <span><kbd>?</kbd>Keys</span>
      </footer>
    </aside>
    )}
    </>
  )
}
