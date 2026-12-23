import { useLayoutEffect, useRef, type RefObject } from 'react'
import type { FileDiffMetadata } from '@pierre/diffs'
import { placeOf, putBack, resetHunkCursor, type Block, type Cursor } from './hunkNav'
import { moved, type Place } from './place'
import { fileKey } from './viewed'

const keyOf = (view: string, path: string) => `${view}\n${path}`

/**
 * Keeps the line being read where it is. `build` is everything the page's rows
 * are laid out from: when it changes for the same file (an edit on disk, the
 * whole file arriving, split, wrap, a panel opening), the line is put back at
 * the same height. When the page turns, its place is remembered for coming back.
 */
export function useKeepPlace(view: string, file: FileDiffMetadata | undefined, build: string, cursor: RefObject<Cursor | null>, moveCursor: (c: Cursor) => void) {
  const path = file?.name
  const last = useRef<{ view: string; path?: string; file?: FileDiffMetadata; build: string; cursor: Block | null } | null>(null)
  const places = useRef(new Map<string, Place>()).current
  const again = useRef<Place | null>(null)
  const was = last.current
  const same = !!was?.path && was.view === view && was.path === path
  // read while rendering: by the time an effect runs the old rows are gone
  if (was?.path && (!same || was.build !== build)) {
    const place = placeOf(was.path, was.cursor, was.file)
    if (same) again.current = place
    else if (place) places.set(keyOf(was.view, was.path), place)
    else places.delete(keyOf(was.view, was.path))
  }
  useLayoutEffect(() => {
    const before = last.current
    const mine = cursor.current?.path === path ? cursor.current : null
    last.current = { view, path, file, build, cursor: mine }
    const place = again.current
    again.current = null
    if (!file || !same || before?.build === build) return
    if (place) putBack(file.name, place, file)
    else if (before?.file && fileKey(before.file) !== fileKey(file)) resetHunkCursor()
    const c = mine && moved(place?.cursor ? place.file : before?.file, file, place?.cursor ?? mine)
    if (c && c.line !== mine.line) moveCursor({ ...mine, ...c, from: mine.from && mine.from + c.line - mine.line })
  })
  return useRef({
    /** where the reader is now; null at the top of a page, with no cursor in view */
    here: () => (last.current?.path ? placeOf(last.current.path, cursor.current?.path === last.current.path ? cursor.current : null, last.current.file) : null),
    get: (view: string, path: string) => places.get(keyOf(view, path)),
    set: (view: string, path: string, place: Place | null) => void (place ? places.set(keyOf(view, path), place) : places.delete(keyOf(view, path))),
  }).current
}
