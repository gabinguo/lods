// What a reviewer has typed but not posted is their work, and a card can be
// rebuilt under it at any time: the worktree is re-read every few seconds, the
// whole-file diff arrives late, and folding a file unmounts its body. So the
// text of every open comment box, and which boxes are open, live here rather
// than in the component, in sessionStorage so a reload keeps them too.

const DRAFT = 'lods:draft:'
const OPEN = 'lods:open:'

function get(key: string): string | null {
  try {
    return sessionStorage.getItem(key)
  } catch {
    return null
  }
}

function set(key: string, value: string | null) {
  try {
    if (value === null) sessionStorage.removeItem(key)
    else sessionStorage.setItem(key, value)
  } catch {
    // storage full or blocked: the box still works, it only stops outliving a rebuild
  }
}

const listeners = new Set<() => void>()
export const draftsChanged = () => listeners.forEach((fn) => fn())

/** run fn whenever a draft starts or stops having text, or a box opens or closes */
export function onDraftsChange(fn: () => void) {
  listeners.add(fn)
  return () => void listeners.delete(fn)
}

export const readDraft = (key: string) => get(DRAFT + key)

export function writeDraft(key: string, body: string) {
  const had = !!get(DRAFT + key)
  set(DRAFT + key, body.trim() ? body : null)
  if (had !== !!body.trim()) draftsChanged()
}

export function clearDraft(key: string) {
  if (get(DRAFT + key) === null) return
  set(DRAFT + key, null)
  draftsChanged()
}

/** the key of every draft that holds text */
export function draftKeys(): string[] {
  try {
    return Object.keys(sessionStorage).filter((k) => k.startsWith(DRAFT)).map((k) => k.slice(DRAFT.length))
  } catch {
    // no storage, no drafts
    return []
  }
}

/** what is written under the names of one card goes with it when its file is renamed */
export function moveDrafts(from: string, to: string) {
  for (const key of draftKeys()) {
    if (!key.startsWith(`${from}:`)) continue
    set(DRAFT + to + key.slice(from.length), get(DRAFT + key))
    set(DRAFT + key, null)
  }
}

/** which boxes a card or a thread has open, so a rebuilt one opens them again */
export function readOpen<T>(key: string): T | null {
  const v = get(OPEN + key)
  if (!v) return null
  try {
    return JSON.parse(v) as T
  } catch {
    return null
  }
}

export function writeOpen(key: string, value: unknown) {
  set(OPEN + key, value == null || value === false ? null : JSON.stringify(value))
}

// Pressing c opens a box that the diff renderer draws a frame or two later.
// Letters typed in between would land on the page, where every one of them is
// a review shortcut. Hold them instead, and hand them to the box that opens.
let held: string | null = null
/** the comment was sent before its box was there to hear it */
let send = false
/** the box they are for, and where in its text they go: only that one takes the focus when it is drawn */
let wanted: { key: string; caret?: [number, number] } | null = null
let timer: ReturnType<typeof setTimeout> | undefined

function onHeldKey(e: KeyboardEvent) {
  // what follows a sent comment is meant for the review again
  if (held === null || send) return
  if (e.key === 'Enter' && (e.metaKey || e.ctrlKey || e.shiftKey)) {
    send = true
    e.preventDefault()
    return e.stopImmediatePropagation()
  }
  if (e.metaKey || e.ctrlKey || e.altKey) return
  if (e.key === 'Escape') return release()
  let next = held
  if (e.key.length === 1) next += e.key
  else if (e.key === 'Backspace') next = next.slice(0, -1)
  else if (e.key === 'Enter') next += '\n'
  else return
  held = next
  e.preventDefault()
  e.stopImmediatePropagation()
}

function release() {
  held = null
  send = false
  clearTimeout(timer)
  window.removeEventListener('keydown', onHeldKey, true)
}

/** start holding keys for a comment box that is about to open, or to be drawn again */
export function holdKeys(key: string, caret?: [number, number]) {
  release()
  held = ''
  wanted = { key, caret }
  window.addEventListener('keydown', onHeldKey, true)
  // a box that never opens must not swallow the keyboard
  timer = setTimeout(release, 1500)
}

// boxes on screen, by draft key: c on a line whose box is already open has no
// new box to hand the keys to, so it goes to that one
const boxes = new Map<string, (add?: string) => void>()

export function registerBox(key: string, claim: (add?: string) => void) {
  boxes.set(key, claim)
  return () => void (boxes.get(key) === claim && boxes.delete(key))
}

/** give the held keys and the focus to the box already open under this key, and `add` to the end of its text; false when there is none */
export function claimBox(key: string, add?: string) {
  const claim = boxes.get(key)
  claim?.(add)
  return !!claim
}

/** whether keys are being held for a box about to open */
export const holding = () => held !== null

/** whether the box with this key was asked for, or was being typed in when its card was rebuilt */
export const isWanted = (key: string) => wanted?.key === key

/** what was typed while the box was opening, where it goes and whether it was sent; stops holding */
export function takeHeldKeys() {
  const taken = { typed: held ?? '', caret: wanted?.caret, send }
  release()
  wanted = null
  return taken
}
