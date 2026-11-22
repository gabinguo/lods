import { existsSync, readFileSync } from 'node:fs'
import { writeJson } from './state.js'
import type { Comment, Patchset } from './types.js'

/**
 * Comments persisted as a JSON file outside the repository (see state.ts), so
 * they survive restarts and can never be committed by accident.
 * ponytail: whole-file rewrite on every change; move to node:sqlite if reviews grow past a few thousand comments.
 */
export class CommentStore {
  private comments: Comment[] = []

  /**
   * `review` is the branch checked out at startup. Comments written before
   * reviews were scoped belong to it: that is the review that was in progress
   * when the tool last ran.
   */
  constructor(private file: string, review: string) {
    this.load()
    if (this.comments.some((c) => !c.review)) {
      for (const c of this.comments) c.review ??= review
      this.save()
    }
  }

  private save() {
    writeJson(this.file, this.comments)
  }

  /**
   * Read before every use: a second lods on the same repository writes this
   * file too, and working from memory would overwrite its comments with ours.
   */
  private load() {
    this.comments = existsSync(this.file) ? JSON.parse(readFileSync(this.file, 'utf-8')) : []
    return this.comments
  }

  all = () => this.load()

  /** Only the comments belonging to one branch's review. */
  forReview = (review: string) => this.load().filter((c) => c.review === review)

  add(c: Comment) {
    this.load()
    this.comments.push(c)
    this.save()
    return c
  }

  update(id: string, fields: Partial<Pick<Comment, 'body' | 'status'>>) {
    const c = this.load().find((x) => x.id === id)
    if (!c) return null
    Object.assign(c, Object.fromEntries(Object.entries(fields).filter(([, v]) => v !== undefined)))
    this.save()
    return c
  }

  reply(id: string, reply: Comment['replies'][number]) {
    const c = this.load().find((x) => x.id === id)
    if (!c) return null
    c.replies.push(reply)
    this.save()
    return c
  }

  remove(id: string) {
    const i = this.load().findIndex((x) => x.id === id)
    if (i === -1) return false
    this.comments.splice(i, 1)
    this.save()
    return true
  }
}

/**
 * Review rounds. Each `mark reviewed` appends one, so a reviewer can ask
 * "what changed since round 2" the way Gerrit compares patchsets.
 */
export class PatchsetStore {
  private list: Patchset[] = []

  /**
   * Rounds are worktree snapshots of one branch, so they are scoped and
   * numbered per review — round 2 of one branch is not round 2 of another, and
   * diffing across the two would produce a patch of nonsense.
   */
  constructor(private file: string, private startReview: string) {
    const review = startReview
    this.load()
    if (this.list.some((p) => !p.review)) {
      for (const p of this.list) p.review ??= review
      writeJson(this.file, this.list)
    }
  }

  /** read before every use, for the same reason as the comments */
  private load() {
    this.list = existsSync(this.file) ? migrate(JSON.parse(readFileSync(this.file, 'utf-8')), this.startReview) : []
    return this.list
  }

  forReview = (review: string) => this.load().filter((p) => p.review === review)

  latest(review: string): Patchset | null {
    return this.forReview(review).at(-1) ?? null
  }

  get(review: string, n: number): Patchset | null {
    return this.forReview(review).find((p) => p.n === n) ?? null
  }

  add(review: string, tree: string, label?: string): Patchset {
    this.load()
    const ps: Patchset = { review, n: (this.latest(review)?.n ?? 0) + 1, tree, at: Date.now(), label }
    this.list.push(ps)
    writeJson(this.file, this.list)
    return ps
  }
}

/** Accept the old single-snapshot file so an in-progress review isn't lost. */
function migrate(data: unknown, review: string): Patchset[] {
  if (Array.isArray(data)) return data as Patchset[]
  const one = data as { tree?: string; at?: number }
  return one?.tree ? [{ review, n: 1, tree: one.tree, at: one.at ?? Date.now() }] : []
}
