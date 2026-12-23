import { useMemo, useRef } from 'react'
import type { FileDiffMetadata } from '@pierre/diffs'
import type { Comment } from '../types'
import { hasAllLines, locate, shownIn, sideLines, type Placed } from './anchor'
import { fileKey } from './viewed'

/**
 * Every comment, with the ones this view shows put where their code is now.
 * `here` holds those alone. A comment that did not move, or whose file did not
 * change, keeps its identity: a new object rebuilds its thread and the rows around it.
 */
export function usePlaced(comments: Comment[], view: string, files: FileDiffMetadata[], hydrated: Map<string, FileDiffMetadata>) {
  const last = useRef(new Map<string, { from: Comment; key: string; placed: Placed }>())
  return useMemo(() => {
    const byPath = new Map(files.map((f) => [f.name, hydrated.get(fileKey(f)) ?? f]))
    // a file renamed since the comment was written; a copy leaves the old name where it was
    const renamed = new Map(files.flatMap((f) => (f.prevName && !byPath.has(f.prevName) ? [[f.prevName, f.name] as const] : [])))
    const texts = new Map<string, ReturnType<typeof sideLines>>()
    const now: typeof last.current = new Map()
    const here: Placed[] = []
    const all = comments.map((c): Placed => {
      if (!shownIn(c, view)) return c
      const filePath = byPath.has(c.filePath) ? c.filePath : renamed.get(c.filePath) ?? c.filePath
      const file = byPath.get(filePath)
      if (!file) {
        // from another view, it is read there, where its file is
        if (c.commit === view) here.push(c)
        return c
      }
      const key = `${fileKey(file)}:${file.isPartial}`
      const was = last.current.get(c.id)
      let placed = was?.from === c && was.key === key ? was.placed : undefined
      if (!placed) {
        const id = `${c.side}:${filePath}`
        if (!texts.has(id)) texts.set(id, sideLines(file, c.side))
        const at = locate(c, texts.get(id)!, hasAllLines(file))
        placed = filePath === c.filePath ? at : { ...at, filePath }
      }
      now.set(c.id, { from: c, key, placed })
      here.push(placed)
      return placed
    })
    last.current = now
    return { all, here, byPath }
  }, [comments, view, files, hydrated])
}
