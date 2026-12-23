import { useMemo, useSyncExternalStore } from 'react'
import type { FileDiffMetadata } from '@pierre/diffs'
import type { Comment } from '../types'
import { hasAllLines, locate, quote, sideLines } from './anchor'
import { claimBox, clearDraft, draftKeys, draftsChanged, holdKeys, moveDrafts, onDraftsChange, readDraft, readOpen, writeDraft, writeOpen } from './drafts'
import type { Lines } from './pickLines'

/**
 * The comment boxes open in each file, one list per view of it. They live
 * outside the card, which is rebuilt whenever its file changes; and opening one
 * is a change to the list, not a request to the card, so nothing is left to be
 * run again when a new card reads it.
 */
export interface Box extends Lines {
  /** with the card it is in, names the draft holding its text */
  id: string
  /** the code it was opened on, which it follows as the file changes, like a posted comment */
  lineContent: string
  context?: Comment['context']
  /** its comment is on the way to the server */
  sending?: boolean
}

/** where a question was asked, for the comment its answer may become */
export type AskPlace = Pick<Box, 'side' | 'lineNumber' | 'startLine' | 'lineContent' | 'context'>

export const cardOf = (view: string, path: string) => `${view}:${path}`
export const draftOf = (card: string, id: string) => `${card}:${id}`

const lists = new Map<string, Box[]>()

export function boxesOf(card: string): Box[] {
  let list = lists.get(card)
  if (!list) {
    const kept = readOpen<Box[] | Lines>(`line:${card}`)
    // an earlier lods kept one box, without its code
    list = Array.isArray(kept) ? kept : kept ? [{ ...kept, id: idOf(kept), lineContent: '' }] : []
    lists.set(card, list)
  }
  return list
}

function store(card: string, list: Box[]) {
  lists.set(card, list)
  writeOpen(`line:${card}`, list.length ? list.map(({ sending, ...b }) => b) : null)
}

function put(card: string, list: Box[]) {
  store(card, list)
  draftsChanged()
}

export const useBoxes = (card: string) => useSyncExternalStore(onDraftsChange, () => boxesOf(card))

const idOf = (p: Lines) => (p.lineNumber ? `${p.side}:${p.startLine ?? p.lineNumber}-${p.lineNumber}` : 'file')

export const quoteOf = (file: FileDiffMetadata, p: Lines) =>
  p.lineNumber ? quote(file, p.side, p.startLine ?? p.lineNumber, p.lineNumber) : { lineContent: '' }

/** a box where its code is now; the stored place is never rewritten, as with a comment */
export const placeBox = <T extends Omit<Box, 'id'>>(b: T, file: FileDiffMetadata) =>
  locate(b, b.lineNumber ? sideLines(file, b.side) : [], hasAllLines(file))

const samePlace = (a: Lines, b: Lines) => a.side === b.side && a.lineNumber === b.lineNumber && a.startLine === b.startLine

/** Open a comment box, or go back into the one already there. `text` is put after what it holds. */
export function openBox(card: string, file: FileDiffMetadata, at: Lines & Partial<Pick<Box, 'lineContent' | 'context'>>, text = '') {
  const fresh = { ...at, ...(at.context ? { lineContent: at.lineContent ?? '' } : quoteOf(file, at)) }
  const place = placeBox(fresh, file)
  const list = boxesOf(card)
  const there = list.find((b) => !b.sending && samePlace(placeBox(b, file), place))
  let id = there?.id ?? idOf(at)
  // a box that has moved with its code keeps the name of the lines it began on
  while (!there && list.some((b) => b.id === id)) id += '+'
  const key = draftOf(card, id)
  holdKeys(key)
  const was = readDraft(key)?.trimEnd()
  const add = text && was ? `\n\n${text}` : text
  if (there && claimBox(key, add)) return
  if (add) writeDraft(key, (was ?? '') + add)
  // one left empty has nothing to keep; one with text stays where it was written
  const kept = list.filter((b) => b === there || b.sending || readDraft(draftOf(card, b.id)))
  put(card, there ? kept : [...kept, { ...fresh, id }])
}

export const closeBox = (card: string, id: string) => put(card, boxesOf(card).filter((b) => b.id !== id))

/** the card of a renamed file, by the one it had: a save still on its way knows only that */
const renamed = new Map<string, string>()

/** The boxes of a renamed file, and what is written in them, go with it. Asked for while drawing, so it tells nobody. */
export function moveBoxes(from: string, to: string) {
  moveDrafts(from, to)
  renamed.delete(to)
  renamed.set(from, to)
  const list = [...boxesOf(to), ...boxesOf(from)]
  store(to, list)
  store(from, [])
}

/** Take a box off the page while its comment is saved; a save that fails brings it back with its text. */
export function sendBox(card: string, id: string, saved: unknown) {
  const now = () => {
    let c = card
    while (renamed.has(c)) c = renamed.get(c)!
    return c
  }
  const mark = (sending: boolean) => put(now(), boxesOf(now()).map((b) => (b.id === id ? { ...b, sending } : b)))
  mark(true)
  return Promise.resolve(saved).then(
    () => {
      clearDraft(draftOf(now(), id))
      closeBox(now(), id)
    },
    (e) => {
      mark(false)
      throw e
    },
  )
}

/** Writing not posted yet, and where it is: a box in a file, or a reply to or an edit of a comment. */
export interface Unsent { key: string; view: string; path: string; comment?: string }

export function readKey(key: string, comments: Pick<Comment, 'id' | 'filePath' | 'commit'>[]): Unsent | null {
  const thread = /^(?:edit|reply):(.+)$/.exec(key)
  if (thread) {
    const c = comments.find((x) => x.id === thread[1])
    return c ? { key, view: c.commit, path: c.filePath, comment: c.id } : null
  }
  const box = /^(since(?::[\d.]+)?|[^:]+):(.+):(?:file|(?:additions|deletions):\d+-\d+\+*)$/.exec(key)
  return box && { key, view: box[1], path: box[2] }
}

export function useUnsent(comments: Comment[]): Unsent[] {
  // one string, so an unchanged answer is the same answer
  const keys = useSyncExternalStore(onDraftsChange, () => draftKeys().sort().join('\n'))
  return useMemo(() => keys.split('\n').flatMap((k) => readKey(k, comments) ?? []), [keys, comments])
}
