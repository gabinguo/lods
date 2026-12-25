import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { AgentId, AskContext, AskModel } from '../../types'
import { api } from '../api'
import { Icon } from '../icons'
import type { AskPlace } from '../boxes'
import type { Cursor } from '../hunkNav'
import type { PanelFrame } from '../panels'
import { selectedCode } from '../selectionMatches'
import type { useAskAgent } from '../useAskAgent'
import { useStored } from '../useStored'
import { AgentLogo } from './AgentLogo'
import { Markdown } from './Markdown'
import { CopyButton, IconButton } from './ui'

interface Turn {
  question: string
  /** what the question was about, kept whole so it can be asked again */
  context?: AskContext
  /** the view it was asked in, and the lines its answer can be put on as a comment */
  view?: string
  place?: AskPlace
  answer: string
  /** the files the agent opened to answer it */
  read?: string[]
  error?: string
  /** the reviewer pressed Stop, or the page went away mid-answer */
  stopped?: boolean
  /** its answer is still coming; found like this in storage, the page went away first */
  writing?: boolean
}

interface Chat {
  /** who it is with; set once it has begun. Only they know its session */
  agent?: AgentId
  session?: string
  turns: Turn[]
  /** the question not sent yet; kept in storage only */
  text?: string
}

interface Props extends PanelFrame {
  agent: ReturnType<typeof useAskAgent>
  open: boolean
  /** changes each time the panel is asked for, so asking again puts the cursor back in the box */
  nonce: number
  onClose: () => void
  /** one conversation is kept per branch, like the rest of a review */
  chatKey: string
  commit: string
  cursor: Cursor | null
  active: string | null
  /** the files in the review: a path in an answer that names one is a link */
  paths: Set<string>
  /** the review holds no change to ask about */
  nothing: boolean
  /** every file of the project, once listed: one outside the review opens beside the diff */
  project: Set<string> | null
  onRead: (path: string, line?: number) => void
  onGo: (path: string, line?: number) => void
  placeFor: (c: AskContext) => AskPlace | undefined
  onComment: (path: string, at: AskPlace, text: string) => void
}

const STARTERS = ['Summarise this change', 'What could break?', 'What is missing a test?']
const CODE_STARTERS = ['Explain this code', 'What could break here?', 'Is this tested?']
// where the server writes a diff too large to quote: to the reader it is the diff, not a file
const PATCH_FILE = /\/ask\/[0-9a-f]{12}\.patch$/

/** a conversation nothing is writing to any more */
const settled = (c: Chat): Chat => ({ ...c, turns: c.turns.map(({ writing, ...t }) => (writing ? { ...t, stopped: true } : t)) })

function readChat(key: string): Chat {
  try {
    const c = JSON.parse(sessionStorage.getItem(key) ?? 'null') as Chat | null
    if (c && Array.isArray(c.turns)) {
      // one kept from before there was a choice was with Claude
      return settled({ ...c, agent: c.turns.length ? (c.agent ?? 'claude') : undefined })
    }
  } catch {
    // blocked or unreadable storage starts a new conversation
  }
  return { turns: [] }
}

function writeChat(key: string, c: Chat) {
  try {
    if (c.turns.length || c.text) sessionStorage.setItem(key, JSON.stringify(c))
    else sessionStorage.removeItem(key)
  } catch {
    // storage full or blocked: the conversation only stops outliving a reload
  }
}

/** the line the cursor is on, or the run of them picked with it */
const linesOf = ({ line, from = line }: Cursor) => (from === line ? { line } : { startLine: Math.min(from, line), line: Math.max(from, line) })

const name = (path: string) => path.split('/').pop() ?? path

/** the part of this answer that is selected, or all of it */
function pickedFrom(foot: Element, answer: string): string {
  const sel = document.getSelection()
  const picked = sel?.toString().trim()
  const from = foot.closest('.ask-turn')?.querySelector('.ask-answer')
  return picked && from?.contains(sel!.anchorNode) && from.contains(sel!.focusNode) ? picked : answer
}

/** a place the way the answers write one, `app.ts:42`; the old side of a line says so */
const label = (c: AskContext) => {
  if (!c.line) return name(c.path)
  const lines = c.startLine && c.startLine < c.line ? `${c.startLine}–${c.line}` : c.line
  return `${name(c.path)}:${lines}${c.side === 'deletions' ? ' (old)' : ''}`
}
// two files can share a name, so a dismissed place is remembered by its path
const spot = (c: AskContext) => `${c.path}:${c.line ?? ''}:${c.side ?? ''}`

const doing = (tool: string, target: string) =>
  PATCH_FILE.test(target) ? 'Reading the diff' : tool === 'Read' ? `Reading ${name(target)}` : tool === 'Shell' ? `Running ${target}` : `Searching for ${target}`

/** what a question was about, under it; a way back there while the file is still in the review */
function Place({ context: c, onGo }: { context: AskContext; onGo?: Props['onGo'] }) {
  const inner = (
    <>
      {c.code ? <Icon.reference size={12} aria-hidden="true" /> : <Icon.file size={12} aria-hidden="true" />}
      <span>{label(c)}</span>
    </>
  )
  // lines are reached by their new number, which an old one is not
  return onGo ? (
    <button type="button" className="ask-place mono" title={`Go to ${c.path}`} onClick={() => onGo(c.path, c.side === 'deletions' ? undefined : (c.startLine ?? c.line))}>
      {inner}
    </button>
  ) : (
    <span className="ask-place mono" title={c.path}>
      {inner}
    </span>
  )
}

const option = (m: AskModel) => (
  <option key={m.value} value={m.value}>
    {m.name}
  </option>
)

/**
 * Questions about the change, answered by a coding agent of the reviewer's
 * own. It stays mounted while hidden, so closing the panel to read the diff
 * does not cut an answer short.
 */
export function AskPanel(p: Props) {
  const [chat, setChat] = useState<Chat>(() => readChat(p.chatKey))
  // the toolbar follows, but only from the next render: this one must already be right
  const talking = chat.turns.length ? (chat.agent ?? null) : null
  const agent = talking ?? p.agent.next
  const { setTalking, choose } = p.agent
  useLayoutEffect(() => setTalking(talking), [talking, setTalking])
  const [text, setText] = useState(chat.text ?? '')
  /** the conversation New replaced, until the next one has begun */
  const [previous, setPrevious] = useState<Chat | null>(null)
  /** what the answer being written is doing right now; null when none is */
  const [busy, setBusy] = useState<string | null>(null)
  const [selected, setSelected] = useState<AskContext | null>(null)
  // the place whose chip was dismissed: moving on to another brings the chip back
  const [dismissed, setDismissed] = useState<string | null>(null)
  // asked for each time the panel opens, so the list is never older than that
  // and kept by agent, so one that answers late never lists its models under another
  const [listed, setListed] = useState<Partial<Record<AgentId, AskModel[]>>>({})
  const models = listed[agent] ?? []
  const stored = {
    // the name it had when Claude was the only one
    claude: useStored<string>('askModel', 'default'),
    codex: useStored<string>('askModel:codex', 'default'),
    agy: useStored<string>('askModel:agy', 'default'),
  }
  const [savedModel, saveModel] = stored[agent]
  // a model that has since been withdrawn falls back to the default instead of failing
  // the question; until the list has arrived, the choice stands
  const model = !models.length || models.some((m) => m.value === savedModel) ? savedModel : 'default'
  useEffect(() => {
    if (p.open) api.askModels(agent).then((l) => l.length && setListed((m) => ({ ...m, [agent]: l })), () => {})
  }, [p.open, agent])
  const box = useRef<HTMLTextAreaElement>(null)
  const log = useRef<HTMLDivElement>(null)
  const abort = useRef<AbortController | null>(null)
  /** where the focus was when the panel took it */
  const before = useRef<Element | null>(null)

  // a checkout under a running server is another review: its own conversation
  const key = useRef(p.chatKey)
  const kept = useRef<Chat>(chat)
  kept.current = { ...chat, text }
  useEffect(() => {
    if (key.current === p.chatKey) return
    writeChat(key.current, kept.current)
    abort.current?.abort()
    abort.current = null
    setBusy(null)
    key.current = p.chatKey
    setPrevious(null)
    const next = readChat(p.chatKey)
    setChat(next)
    setText(next.text ?? '')
  }, [p.chatKey])
  useEffect(() => {
    if (key.current === p.chatKey) writeChat(p.chatKey, kept.current)
    // written when an answer ends rather than on every word of it, and below when the page goes away
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chat.turns.length, busy === null])
  useEffect(() => {
    const save = () => writeChat(key.current, kept.current)
    window.addEventListener('pagehide', save)
    return () => {
      window.removeEventListener('pagehide', save)
      abort.current?.abort()
    }
  }, [])

  // the browser drops the selection once the box takes the focus, so it is read before that
  const takeSelection = useCallback(() => {
    const s = selectedCode()
    if (s) setSelected(s)
  }, [])
  // opened with nothing selected, it is not about the code selected last time,
  // nor is it once the page has turned to another file
  useEffect(() => {
    if (p.open) setSelected(selectedCode())
  }, [p.open])
  useEffect(() => setSelected((s) => (s && s.path !== p.active ? null : s)), [p.active])
  useEffect(() => {
    if (!p.open) return
    takeSelection()
    const now = document.activeElement
    if (!now?.closest('.ask-panel')) before.current = now
    box.current?.focus()
  }, [p.open, p.nonce, takeSelection])
  // closing takes the focus down with the panel: hand it back to where it was
  useEffect(() => {
    if (!p.open && document.activeElement === document.body) (before.current as HTMLElement | null)?.focus?.({ preventScroll: true })
  }, [p.open])

  const asking = useMemo<AskContext | null>(() => {
    if (selected) return selected
    // a cursor left behind in another file is not what the reviewer is looking at
    const at = p.cursor && (!p.active || p.cursor.path === p.active) ? p.cursor : null
    const c: AskContext | null = at ? { path: at.path, side: at.side, ...linesOf(at) } : p.active ? { path: p.active } : null
    return c && spot(c) !== dismissed ? c : null
  }, [selected, p.cursor, p.active, dismissed])

  // follow the answer down, unless the reviewer has scrolled up to read
  const pinned = useRef(true)
  useEffect(() => {
    if (pinned.current && log.current) log.current.scrollTop = log.current.scrollHeight
  }, [chat, busy, p.open])

  const send = async (question: string, context: AskContext | null = asking) => {
    question = question.trim()
    if (!question || busy !== null) return
    const run = new AbortController()
    abort.current = run
    pinned.current = true
    setText('')
    setSelected(null)
    setPrevious(null)
    setBusy('Thinking')
    setChat((c) => ({ ...c, agent, turns: [...c.turns, { question, context: context ?? undefined, view: p.commit, place: context ? p.placeFor(context) : undefined, answer: '', writing: true }] }))
    // an answer that outlived its conversation (New, another branch) has nowhere to go
    const live = () => abort.current === run
    const last = (change: (t: Turn) => Turn) =>
      live() && setChat((c) => ({ ...c, turns: c.turns.map((t, i) => (i === c.turns.length - 1 ? change(t) : t)) }))
    try {
      await api.ask({ agent, question, session: chat.session, commit: p.commit, context: context ?? undefined, model: model === 'default' ? undefined : model }, run.signal, (e) => {
        if (!live()) return
        if (e.type === 'session') setChat((c) => ({ ...c, session: e.id }))
        else if (e.type === 'text') {
          setBusy('Writing')
          last((t) => ({ ...t, answer: (t.answer + e.text).trimStart() }))
        } else if (e.type === 'tool') {
          setBusy(doing(e.name, e.target))
          if (e.name === 'Read' && !PATCH_FILE.test(e.target)) last((t) => (t.read?.includes(e.target) ? t : { ...t, read: [...(t.read ?? []), e.target] }))
        }
        else if (e.type === 'error') last((t) => ({ ...t, error: e.message }))
      })
    } catch (e) {
      last((t) => (run.signal.aborted ? { ...t, stopped: true } : { ...t, error: String(e).replace(/^\w*Error:\s*/, '') }))
    }
    if (live()) {
      last(({ writing, ...t }) => t)
      abort.current = null
      setBusy(null)
    }
  }

  /** a new conversation, with the agent on screen or the one just picked */
  const startOver = (next: AgentId = agent) => {
    abort.current?.abort()
    abort.current = null
    setBusy(null)
    setPrevious(settled(chat))
    setChat({ turns: [] })
    choose(next)
  }

  const { paths, onGo, project, onRead } = p
  // names two files share: those keep their path, or the link would not say which
  const shared = useMemo(() => {
    const seen = new Set<string>()
    return new Set([...paths].map(name).filter((n) => seen.size === seen.add(n).size))
  }, [paths])
  const link = useCallback(
    (code: string) => {
      const m = /^(.+?)(?::(\d+)(?:[-–]\d+)?)?$/.exec(code)
      if (!m) return undefined
      const line = m[2] ? Number(m[2]) : undefined
      if (!paths.has(m[1])) return project?.has(m[1]) ? { go: () => onRead(m[1], line), label: code, title: `Open ${code} beside the diff` } : undefined
      return { go: () => onGo(m[1], line), label: shared.has(name(m[1])) ? code : name(code) }
    },
    [paths, shared, onGo, project, onRead],
  )

  // sent again as it was asked, in place of the answer that never came
  const retry = () => {
    const t = chat.turns[chat.turns.length - 1]
    if (!t || busy !== null) return
    setChat((c) => ({ ...c, turns: c.turns.slice(0, -1) }))
    send(t.question, t.context ?? null)
  }

  if (!p.open) return null
  const answering = busy !== null
  const who = p.agent.name
  const context = asking
  return (
    <aside
      className="ask-panel"
      hidden={p.hidden}
      style={{ width: p.width }}
      aria-label={`Ask ${who}`}
      onPointerDownCapture={takeSelection}
      onKeyDown={(e) => {
        if (e.key === 'Escape') p.onClose()
        // typing here is never one of the review's shortcuts; on a link or a button they still work
        const typing = !!(e.target as Element).closest('textarea, input, select')
        if ((typing || e.key === 'Escape') && !e.metaKey && !e.ctrlKey) e.stopPropagation()
      }}
    >
      <div className="ask-grip" {...p.grip} />
      <header className="ask-head">
        <AgentLogo agent={agent} size={16} />
        {p.agent.choices.length > 1 ? (
          <>
            <h2>Ask</h2>
            <select
              className="ask-agent"
              value={agent}
              aria-label="Agent"
              title={chat.turns.length ? 'Another agent starts a new conversation' : undefined}
              onChange={(e) => {
                const id = e.target.value as AgentId
                if (chat.turns.length) startOver(id)
                else choose(id)
              }}
            >
              {p.agent.choices.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </>
        ) : (
          <h2>Ask {who}</h2>
        )}
        {chat.turns.length > 0 && <IconButton icon={Icon.draft} label="Start a new conversation" onClick={() => (startOver(), box.current?.focus())} />}
        <IconButton icon={Icon.close} label="Close (Esc)" onClick={p.onClose} />
      </header>

      <div
        className="ask-log"
        ref={log}
        onScroll={(e) => {
          const el = e.currentTarget
          pinned.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40
        }}
      >
        {chat.turns.length === 0 && (
          <div className="ask-empty">
            <h3>{context?.code ? 'Ask about the selected code' : 'Ask about this change'}</h3>
            <p>{who} has the diff and can read the rest of the repository. {agent === 'codex' ? 'It can’t change files.' : 'It can’t edit files or run commands.'}</p>
            {(context?.code ? CODE_STARTERS : p.nothing ? [] : STARTERS).map((s) => (
              <button key={s} type="button" className="ask-starter" onClick={() => send(s)}>
                <span>{s}</span>
                <Icon.send size={13} aria-hidden="true" />
              </button>
            ))}
            {previous && (
              <button
                type="button"
                className="ask-starter ask-restore"
                onClick={() => {
                  setChat(previous)
                  setPrevious(null)
                  if (previous.agent) choose(previous.agent)
                  box.current?.focus()
                }}
              >
                <span>Bring back the last conversation</span>
                <Icon.reopen size={13} aria-hidden="true" />
              </button>
            )}
          </div>
        )}
        {chat.turns.map((t, i) => {
          const last = i === chat.turns.length - 1
          const live = last && answering
          return (
            <section key={i} className="ask-turn">
              {/* stays in view while its answer scrolls, unless it is long enough to be in the way */}
              <div className={`ask-question${t.question.length > 160 || t.question.split('\n').length > 3 ? ' is-long' : ''}`}>
                <h3>{t.question}</h3>
                {t.context && <Place context={t.context} onGo={p.paths.has(t.context.path) ? p.onGo : undefined} />}
              </div>
              {t.answer && <Markdown className="ask-answer" text={t.answer} link={link} copyCode />}
              {t.error && (
                <div className="ask-error" role="alert">
                  <Icon.warning size={15} aria-hidden="true" />
                  <span>{t.error}</span>
                  {last && !live && (
                    <button type="button" onClick={retry}>
                      Try again
                    </button>
                  )}
                </div>
              )}
              {live ? (
                <p className="ask-status" role="status">
                  <Icon.busy size={13} aria-hidden="true" />
                  <span>{busy}</span>
                </p>
              ) : (
                (t.answer || t.stopped) && (
                  <div className="ask-turn-foot">
                    <span title={t.read?.join('\n')}>{t.stopped ? 'Stopped' : t.read?.length ? `Read ${t.read.length} file${t.read.length === 1 ? '' : 's'}` : ''}</span>
                    {t.stopped && last && (
                      <button type="button" className="text-btn" onClick={retry}>
                        <Icon.reopen size={13} aria-hidden="true" />
                        Try again
                      </button>
                    )}
                    {t.answer && t.place && t.view === p.commit && p.paths.has(t.context!.path) && (
                      <button
                        type="button"
                        className="text-btn"
                        title={`Start a comment on ${label(t.context!)} with this answer, or with the part of it you select`}
                        // pressing it must not drop the part selected
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={(e) => p.onComment(t.context!.path, t.place!, pickedFrom(e.currentTarget, t.answer))}
                      >
                        <Icon.comment size={13} aria-hidden="true" />
                        Comment
                      </button>
                    )}
                    {t.answer && <CopyButton text={t.answer} label="Copy this answer as Markdown" words />}
                  </div>
                )
              )}
            </section>
          )
        })}
      </div>

      <div className="ask-compose">
        <div
          className="ask-box"
          // the whole box is the field: a press beside the text still lands in it
          onMouseDown={(e) => {
            if ((e.target as Element).closest('button, select, textarea')) return
            e.preventDefault()
            box.current?.focus()
          }}
        >
          {context && (
            <span className="ask-chip" title={`Sent with the question: ${context.path}${context.code ? ' and the selected code' : ''}`}>
              {context.code ? <Icon.reference size={12} aria-hidden="true" /> : <Icon.file size={12} aria-hidden="true" />}
              <span className="mono">{label(context)}</span>
              <button type="button" aria-label="Ask without this context" title="Ask without this context" onClick={() => (selected ? setSelected(null) : setDismissed(spot(context)))}>
                <Icon.close size={10} aria-hidden="true" />
              </button>
            </span>
          )}
          <textarea
            ref={box}
            rows={1}
            value={text}
            placeholder={chat.turns.length ? 'Ask a follow-up' : 'Type a question'}
            aria-label={`Question for ${who}`}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              // Enter that picks a word in an input method is not a send
              if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing) return
              e.preventDefault()
              send(text)
            }}
          />
          <div className="ask-foot">
            {models.length > 0 && (
              <select className="ask-model" value={model} aria-label="Model" title={models.find((m) => m.value === model)?.description} onChange={(e) => saveModel(e.target.value)}>
                {models.filter((m) => !m.older).map(option)}
                {models.some((m) => m.older) && <optgroup label="Earlier models">{models.filter((m) => m.older).map(option)}</optgroup>}
              </select>
            )}
            {/* one button in both states, so the keyboard stays on it when an answer starts or ends */}
            <button
              type="button"
              className={`ask-send${answering ? ' is-stop' : ''}`}
              disabled={!answering && !text.trim()}
              aria-label={answering ? 'Stop' : 'Ask'}
              title={answering ? 'Stop answering' : 'Ask (Enter). Shift+Enter starts a new line'}
              onClick={() => (answering ? abort.current?.abort() : send(text))}
            >
              {answering ? <Icon.stop size={13} weight="fill" aria-hidden="true" /> : <Icon.send size={15} weight="bold" aria-hidden="true" />}
            </button>
          </div>
        </div>
      </div>
    </aside>
  )
}
