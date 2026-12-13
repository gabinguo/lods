/**
 * A save that did not reach the server, said out loud. Progress and preferences
 * are written behind the reviewer's back, so a write that fails leaves a screen
 * that looks saved and is not: the tick is there until the next reload. The
 * hooks that write have no toast of their own, so they raise this and the app
 * shows it.
 */
const EVENT = 'lods:save-failed'

export const saveFailed = (what: string) => () => void window.dispatchEvent(new CustomEvent(EVENT, { detail: what }))

/** Hear about failed saves; returns the function that stops listening. */
export function onSaveFailed(hear: (what: string) => void) {
  const on = (e: Event) => hear((e as CustomEvent<string>).detail)
  window.addEventListener(EVENT, on)
  return () => window.removeEventListener(EVENT, on)
}
