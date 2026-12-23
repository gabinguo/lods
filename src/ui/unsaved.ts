/**
 * Ticks written on this page that the server has not confirmed, by view and
 * then by file. They are laid over whatever the server answers, and sent again
 * until it takes them: a server that was down must not cost the reader a tick.
 */
export class Unsaved<T> {
  // answers can overtake each other, and one from before another says less than it
  private asked = 0
  private taken = 0
  // boxed, so a tick made twice while the first save is on its way is still two writes
  private views = new Map<string, Map<string, { value: T }>>()

  add(view: string, files: Record<string, T>) {
    const held = this.views.get(view) ?? new Map()
    for (const [path, value] of Object.entries(files)) held.set(path, { value })
    this.views.set(view, held)
  }

  /** What to send for each view, and what to call once the server has it. */
  batches() {
    return [...this.views].filter(([, held]) => held.size).map(([view, held]) => {
      const sent = new Map(held)
      const saved = () => {
        for (const [path, box] of sent) if (held.get(path) === box) held.delete(path)
      }
      return { view, files: values(sent), saved }
    })
  }

  /** Call when asking the server; the answer to that ask is worth reading only while this returns true. */
  ask() {
    const mine = ++this.asked
    return () => mine > this.taken && !!(this.taken = mine)
  }

  /** The server's answer, with what it does not know yet on top. */
  over<S>(all: Record<string, S>, merge: (stored: S | undefined, files: Record<string, T>) => S): Record<string, S> {
    const out = { ...all }
    for (const [view, held] of this.views) if (held.size) out[view] = merge(all[view], values(held))
    return out
  }

  /** the files still to be saved, once each: a tick in a commit is written to that view and to the whole change */
  paths(): string[] {
    return [...this.views.values()].flatMap((held) => [...held.keys()])
  }
}

const values = <T>(held: Map<string, { value: T }>) => Object.fromEntries([...held].map(([path, box]) => [path, box.value])) as Record<string, T>
