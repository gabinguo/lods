import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import type { FileDiffMetadata } from '@pierre/diffs'
import type { Comment, Meta } from '../../types'
import type { Placed } from '../anchor'
import type { Unsent } from '../boxes'
import { answer, waitsForYou, who } from '../replies'
import { FileIcon } from '../fileIcon'
import { ago } from '../ago'
import { diffStat } from '../diffStat'
import { Icon } from '../icons'
import type { ThemeChoice } from './theme'
import { BasePicker, ViewPicker } from './Pickers'
import { CommentCount, DiffStat, IconButton, ProgressRing, StatusWord } from './ui'
import { ProjectTree } from './ProjectTree'
import { where } from '../where'
import { buildTree, countFiles, joinOnly, type Dir } from '../tree'
import { useStored } from '../useStored'
import { fileSize } from './NoText'

/** What the side bar lists: the files to read, every comment, or the whole project. */
export type View = 'files' | 'comments' | 'project'

/** One row of the list: a file, or a folder of the tree. `key` tells the two groups' folders apart. */
type Line = { key: string; depth: number; file: FileDiffMetadata } | { key: string; depth: number; dir: Dir; shown: boolean }

interface Props {
  meta: Meta
  commit: string
  /** commits read to the end, ticked in the view menu */
  commitsRead: Set<string>
  onCommit: (sha: string) => void
  /** what is left to read, then what is viewed: the order j and k walk */
  files: FileDiffMetadata[]
  /** the whole review in scope, whatever the filter leaves listed */
  totalFiles: number
  totalViewed: number
  active: string | null
  viewed: Set<string>
  /** files read part of the way: how many of their hunks are ticked */
  hunkProgress: Map<string, { done: number; total: number }>
  /** viewed once, then changed — listed as unviewed, but said out loud */
  changedSinceViewed: Set<string>
  comments: Comment[]
  /** Every comment on the repository, including ones this view cannot render. */
  allComments: Placed[]
  draftsTotal: number
  draftsHere: number
  /** writing not posted yet, wherever it is */
  unsent: Unsent[]
  onUnsent: (u: Unsent) => void
  onFile: (path: string) => void
  /** Jump the review to one comment thread. */
  onComment: (id: string) => void
  /** copy comments as a prompt for a coding agent: the ones given, or every unresolved one */
  onCopyForAgent: (picked?: Comment[]) => void
  theme: ThemeChoice
  onTheme: (t: ThemeChoice) => void
  onBase: (base: string | null) => void
  /** when the list of bases was last asked for, in ms */
  askBase: number
  /** files listed without their content, and their size in bytes */
  large: Record<string, number>
  filter: string
  onFilter: (f: string) => void
  /** when the filter field was last asked for, in ms */
  findFile: number
  /** set while the review scope leaves files out */
  scope: { shown: number; of: number } | null
  onScope: () => void
  onSettings: () => void
  onHelp: () => void
  view: View
  onView: (v: View) => void
  /** every file of the project; null until it has been fetched */
  project: string[] | null
  /** the paths under review, which open as a diff */
  changed: Set<string>
  /** the project file on screen beside the diff, if one is */
  reference: string | null
  onProjectFile: (path: string) => void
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
      className="icon-btn"
      onClick={() => onTheme(NEXT[theme])}
      title={`${THEME_LABEL[theme]}. Click for ${THEME_LABEL[NEXT[theme]].toLowerCase()}  ( t )`}
      aria-label={`Colour theme: ${THEME_LABEL[theme]}. Change`}
    >
      <Glyph size={16} aria-hidden="true" />
    </button>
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

export function Sidebar(p: Props) {
  const { meta, commit, files, viewed, changedSinceViewed, comments, active, view } = p
  // viewed files are done with: listed under a line of their own, and out of the way on request
  const [showViewed, setShowViewed] = useState(true)
  // the filter takes room only while it is wanted
  const [finding, setFinding] = useState(0)
  const filterRef = useRef<HTMLInputElement>(null)
  const [asTree, setAsTree] = useStored('filesAsTree', false)
  const [shut, setShut] = useState<Set<string>>(new Set())
  // cleared from elsewhere, an empty field nobody is typing in goes too
  useEffect(() => {
    if (!p.filter && document.activeElement !== filterRef.current) setFinding(0)
  }, [p.filter])
  // the / key asks for the field, sometimes before the side bar itself is there;
  // an old request must not open it again each time the side bar comes back
  // before the next key is heard: a letter typed right after / belongs in the field, and outside it is a shortcut
  useLayoutEffect(() => {
    if (p.findFile > Date.now() - 1000) setFinding(p.findFile)
  }, [p.findFile])
  useLayoutEffect(() => {
    if (finding) filterRef.current?.focus()
  }, [finding])
  // The comments panel shows one side of the review at a time: what still needs
  // an answer, or what is settled. Mixed, the settled ones bury the open ones.
  const [showing, setShowing] = useState<'open' | 'resolved'>('open')
  // what the commit on the page says it does: the reason its files are read together
  const subject = meta.commits.find((c) => c.sha === commit)?.subject
  const openCount = useMemo(() => p.allComments.filter((c) => c.status !== 'resolved').length, [p.allComments])
  const answered = useMemo(() => p.allComments.filter(waitsForYou).length, [p.allComments])
  // by file, then by line: the order the diff is read in
  const listed = useMemo(() => {
    const byFile = new Map<string, Placed[]>()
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
  const todo = files.filter((f) => !viewed.has(f.name))
  const done = files.filter((f) => viewed.has(f.name))
  // the list is one stop for Tab, on the file being read; the arrows move between its rows
  const listedFiles = showViewed ? files : todo
  const lines = (list: FileDiffMetadata[], group: string): Line[] => {
    if (!asTree) return list.map((file) => ({ key: file.name, depth: 0, file }))
    const byName = new Map(list.map((f) => [f.name, f]))
    const out: Line[] = []
    // a folder's own files first: the order the review walks them in
    const walk = (d: Dir, depth: number) => {
      for (const f of d.files) out.push({ key: f, depth, file: byName.get(f)! })
      for (const x of d.dirs) {
        const dir = joinOnly(x)
        const key = `${group}:${dir.path}`
        // a match is never left inside a folded folder
        const shown = !!p.filter || !shut.has(key)
        out.push({ key, depth, dir, shown })
        if (shown) walk(dir, depth + 1)
      }
    }
    walk(buildTree(list.map((f) => f.name)), 0)
    return out
  }
  const todoLines = lines(todo, 'todo')
  const doneLines = showViewed ? lines(done, 'done') : []
  const allLines = [...todoLines, ...doneLines]
  const activeLine = allLines.find((l) => 'file' in l && l.key === active)
  const stop = (activeLine ?? allLines[0])?.key
  const fold = (key: string, to: boolean) =>
    setShut((prev) => {
      const next = new Set(prev)
      to ? next.add(key) : next.delete(key)
      return next
    })
  // every folder, the ones inside a folded one too: opening it again shows it folded all the way down
  const foldAll = () =>
    setShut(new Set(files.flatMap((f) => {
      const parts = f.name.split('/').slice(0, -1)
      return parts.flatMap((_, i) => ['todo', 'done'].map((group) => `${group}:${parts.slice(0, i + 1).join('/')}`))
    })))
  // the review can move on into a folded folder: it opens
  useEffect(() => {
    if (active) setShut((prev) => new Set([...prev].filter((k) => !active.startsWith(`${k.slice(k.indexOf(':') + 1)}/`))))
  }, [active])
  // keep the current file's row on screen as the review moves through the list
  const activeListed = !!activeLine
  useEffect(() => {
    document.querySelector('.sidebar li.file-row[aria-current="true"]')?.scrollIntoView({ block: 'nearest' })
  }, [active, view, asTree, activeListed])
  const onRowKey = (e: KeyboardEvent<HTMLElement>) => {
    const rows = [...e.currentTarget.querySelectorAll<HTMLElement>('.file-row, .dir-row')]
    const i = rows.indexOf(e.target as HTMLElement)
    const next = e.key === 'ArrowDown' ? i + 1 : e.key === 'ArrowUp' ? i - 1 : e.key === 'Home' ? 0 : e.key === 'End' ? rows.length - 1 : null
    if (i < 0 || next === null || e.metaKey || e.ctrlKey || e.altKey) return
    e.preventDefault()
    rows[next]?.focus()
  }
  // Enter in the filter keeps the file it found and goes to it; the arrows try the others
  const onFilterKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.nativeEvent.isComposing) return
    if (e.key === 'Escape') return void (e.currentTarget.blur(), p.onFilter(''), setFinding(0))
    const i = listedFiles.findIndex((f) => f.name === active)
    const to = e.key === 'Enter' ? active : e.key === 'ArrowDown' ? listedFiles[i + 1]?.name : e.key === 'ArrowUp' ? listedFiles[i - 1]?.name : undefined
    if (!to) return
    e.preventDefault()
    if (e.key === 'Enter') e.currentTarget.blur()
    p.onFile(to)
  }
  const changedHere = files.filter((f) => changedSinceViewed.has(f.name)).length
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

  const total = p.totalFiles
  const left = total - p.totalViewed
  const indent = (depth: number) => (depth ? { paddingLeft: `calc(var(--s2) + ${depth * 14}px)` } : undefined)
  const line = (l: Line) => {
    if ('file' in l) return row(l.file, l.depth)
    const n = countFiles(l.dir)
    const toggle = () => fold(l.key, l.shown)
    return (
      <li
        key={l.key}
        className="dir-row"
        style={indent(l.depth)}
        onClick={toggle}
        onKeyDown={(e) => {
          if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') (e.preventDefault(), fold(l.key, e.key === 'ArrowLeft'))
          else activate(toggle)(e)
        }}
        tabIndex={l.key === stop ? 0 : -1}
        role="button"
        aria-expanded={l.shown}
        title={l.dir.path}
      >
        <span className="tree-caret">{l.shown ? <Icon.caretDown size={11} aria-hidden="true" /> : <Icon.caretRight size={11} aria-hidden="true" />}</span>
        <span className="tree-name">{l.dir.name}</span>
        <span className="dir-count mono" aria-label={`${n} file${n === 1 ? '' : 's'}`}>{n}</span>
      </li>
    )
  }
  const row = (f: FileDiffMetadata, depth: number) => {
    const own = ownComments.get(f.name) ?? []
    const reply = own.find(waitsForYou)
    const part = p.hunkProgress.get(f.name)
    const { add, del } = diffStat(f)
    const cut = f.name.lastIndexOf('/')
    const isChanged = changedSinceViewed.has(f.name)
    const mine = p.unsent.filter((u) => u.path === f.name)
    const unsent = mine.find((u) => u.view === commit) ?? mine[0]
    return (
      <li
        key={f.name}
        // is-viewed, not viewed: a bare .viewed would be global
        style={indent(depth)}
        className={`file-row${f.name === active ? ' active' : ''}${viewed.has(f.name) ? ' is-viewed' : ''}`}
        onClick={() => p.onFile(f.name)}
        onKeyDown={activate(() => p.onFile(f.name))}
        tabIndex={f.name === stop ? 0 : -1}
        role="button"
        aria-current={f.name === active ? 'true' : undefined}
        title={f.name}
      >
        {/* one glyph says how far you are with the file: not opened, part read, done */}
        <span className="row-glyph">
          {viewed.has(f.name) ? (
            <Icon.viewed size={16} weight="fill" className="viewed-mark" role="img" alt="Viewed" />
          ) : (
            <ProgressRing done={part?.done ?? 0} total={part?.total ?? 1} label={part ? `${part.done} of ${part.total} hunks viewed` : 'Not viewed'} />
          )}
        </span>
        <span className="name">{f.name.slice(cut + 1)}</span>
        <span className="dir"><bdi>{cut > 0 && !asTree ? f.name.slice(0, cut) : ''}</bdi></span>
        {isChanged && <span className="restale" role="img" title="You viewed this file, then it changed. It needs another read." aria-label="changed since you viewed it" />}
        {unsent && (
          <IconButton
            icon={Icon.draft}
            size={13}
            className="sm row-unsent"
            label="A comment you started here is not posted yet: go to it"
            onClick={(e) => {
              e.stopPropagation()
              p.onUnsent(unsent)
            }}
          />
        )}
        {own.length > 0 && (
          <CommentCount
            n={own.length}
            answered={!!reply}
            title={reply ? 'An answer is waiting for you: go to it' : `Jump to the first of ${own.length} comment${own.length > 1 ? 's' : ''}  (] / [ to walk them)`}
            onClick={(e) => {
              e.stopPropagation()
              p.onComment((reply ?? own[0]).id)
            }}
          />
        )}
        <StatusWord type={f.type} />
        {p.large[f.name] ? <span className="delta mono">{fileSize(p.large[f.name])}</span> : f.hunks.length > 0 && <DiffStat add={add} del={del} />}
      </li>
    )
  }

  return (
    <aside className="sidebar">
      <div className="side-top">
        <BasePicker meta={meta} onBase={p.onBase} ask={p.askBase} />
      </div>
      {meta.baseError && (
        <p className="side-note is-error" role="status">
          <Icon.warning size={14} aria-hidden="true" />
          {meta.baseError}
        </p>
      )}
      {/* with nothing to review the page itself offers this */}
      {meta.lastBase && total > 0 && (
        <p className="side-note">
          Last reviewed against {meta.lastBase}
          <button type="button" className="linkish" onClick={() => p.onBase(meta.lastBase!)}>Use it again</button>
        </p>
      )}
      {view === 'files' && (
      <section className="side-panel side-files">
        <div className="side-progress">
          <p>
            {total > 0 && !left ? (
              <><strong>Done</strong> all {total} files viewed</>
            ) : (
              <><strong>{left}</strong> file{left === 1 ? '' : 's'} left of {total}</>
            )}
          </p>
          <div className="side-meter" role="progressbar" aria-label="Files viewed" aria-valuemin={0} aria-valuemax={total} aria-valuenow={p.totalViewed}>
            {/* one block a file while the blocks are wide enough to see; one bar after that */}
            {total <= 60 ? (
              Array.from({ length: total }, (_, i) => <i key={i} className={i < p.totalViewed ? 'done' : i === p.totalViewed && p.hunkProgress.size > 0 ? 'part' : ''} />)
            ) : (
              <i className="done" style={{ flex: `0 0 ${(100 * p.totalViewed) / total}%` }} />
            )}
          </div>
        </div>
        <div className="side-tools-row">
          <ViewPicker meta={meta} commit={commit} read={p.commitsRead} onCommit={p.onCommit} />
          <span className="side-tools">
            <IconButton icon={Icon.search} active={!!finding || !!p.filter} label="Filter files  ( / )" onClick={() => setFinding(finding && !p.filter ? 0 : Date.now())} />
            <IconButton
              icon={Icon.scope}
              active={!!p.scope}
              weight={p.scope ? 'fill' : undefined}
              label={p.scope ? `Review scope: ${p.scope.shown} of ${p.scope.of} files  (o)` : 'Choose which folders are in the review  (o)'}
              onClick={p.onScope}
            />
            {asTree && !p.filter && <IconButton icon={Icon.collapseAll} label="Collapse folders" onClick={foldAll} />}
            <IconButton icon={asTree ? Icon.asList : Icon.asTree} label={asTree ? 'View as list' : 'View as tree'} onClick={() => setAsTree(!asTree)} />
            <IconButton icon={Icon.project} label="Browse every file of the project" onClick={() => p.onView('project')} />
          </span>
        </div>
        {subject && <p className="side-commit" title={subject}>{subject}</p>}
        {(!!finding || p.filter) && (
          <label className="side-filter">
            <Icon.search size={14} aria-hidden="true" />
            <input
              ref={filterRef}
              className="file-filter"
              aria-label="Filter files by path"
              placeholder="Filter files"
              value={p.filter}
              onChange={(e) => p.onFilter(e.target.value)}
              onBlur={() => !p.filter && setFinding(0)}
              onKeyDown={onFilterKey}
            />
            {p.filter && (
              <>
                <span className="side-filter-count mono">{files.length} of {p.totalFiles}</span>
                <IconButton icon={Icon.close} size={14} className="sm" label="Clear the filter" onClick={() => (p.onFilter(''), filterRef.current?.focus())} />
              </>
            )}
          </label>
        )}
        {changedHere > 0 && (
          <p className="side-note changed-note" title="Viewed earlier, changed since. Read them again.">
            <span className="restale" aria-hidden="true" />
            {changedHere} changed since viewed
          </p>
        )}
        {draftNote}
        <div className="side-body" onKeyDown={onRowKey}>
          {files.length === 0 && (
            <p className="side-quiet">
              {p.filter ? 'No file matches the filter.' : p.scope ? 'Nothing in the review scope.' : 'No changed files in this view.'}
            </p>
          )}
          <ul aria-label="Files left to read">{todoLines.map(line)}</ul>
          {done.length > 0 && (
            <>
              <button type="button" className="side-fold" aria-expanded={showViewed} onClick={() => setShowViewed((v) => !v)}>
                {showViewed ? <Icon.caretDown size={11} aria-hidden="true" /> : <Icon.caretRight size={11} aria-hidden="true" />}
                Viewed {done.length}
              </button>
              {showViewed && <ul aria-label="Viewed files">{doneLines.map(line)}</ul>}
            </>
          )}
        </div>
      </section>
      )}

      {view === 'project' && (
      <section className="side-panel">
        <PanelHead title="Project files" count={p.project?.length} />
        <ProjectTree paths={p.project} changed={p.changed} current={p.reference ?? active} onOpen={p.onProjectFile} />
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
            No comments yet. Press <kbd>c</kbd> on a line, or the blue button beside its number.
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
                        const last = answer(c)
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
                              {last && <span className="answer"><b>{who(last.author)}</b> <Preview text={last.body} /></span>}
                              <span className="where">
                                {where(c)}
                                {!last && c.replies.length > 0 && <> · {c.replies.length} {c.replies.length === 1 ? 'reply' : 'replies'}</>}
                                {' · '}{ago(c.createdAt)}
                                {waitsForYou(c) && <span className="c-tag answered">answered</span>}
                                {c.outdated && <span className="c-tag" title="The code this was written about has changed since">outdated</span>}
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
      <footer className="side-foot">
        <IconButton icon={Icon.settings} label="Settings  ( , )" onClick={p.onSettings} />
        <ThemeToggle theme={p.theme} onTheme={p.onTheme} />
        <IconButton icon={Icon.keyboard} label="Keyboard shortcuts  ( ? )" onClick={p.onHelp} />
        <button type="button" className="ghost side-switch" onClick={() => p.onView(view === 'files' ? 'comments' : 'files')}>
          {view === 'files' ? <Icon.comments size={15} aria-hidden="true" /> : <Icon.explorer size={15} aria-hidden="true" />}
          {view !== 'files' ? 'Files' : openCount ? `${openCount} comment${openCount === 1 ? '' : 's'}` : 'Comments'}
          {view === 'files' && answered > 0 && <span className="c-tag answered">{answered} answered</span>}
        </button>
      </footer>
    </aside>
  )
}
