export interface Commit {
  sha: string
  short: string
  author: string
  date: number
  subject: string
}

export interface Patchset {
  /** branch this round belongs to; see Comment.review */
  review: string
  /** 1-based round number within that review, shown to the reviewer */
  n: number
  /** git tree object of the worktree at that moment */
  tree: string
  at: number
  label?: string
}

export interface Meta {
  repoName: string
  /**
   * The server's own code changed on disk after it started, so it is older than
   * the page it serves. Absent on a server from before this was reported, which
   * is older still.
   */
  stale?: boolean
  branch: string
  base: string | null
  /** the base last picked for this branch, when none is set now */
  lastBase?: string | null
  /** set when the configured base no longer resolves */
  baseError: string | null
  /** branches and remotes offered in the base picker */
  refs: string[]
  commits: Commit[]
  /** review rounds, oldest first — each is a remembered worktree state */
  patchsets: Patchset[]
  /** file extensions with language intelligence available */
  languages: string[]
  /** files with more changed lines than this start collapsed */
  collapseOver: number
  /** whether type errors are shown on changed lines */
  diagnostics: boolean
  /** exclude globs in effect, so the UI can say what is being hidden */
  excluded: string[]
  /** language servers in use and the environment each is bound to */
  environments: { name: string; extensions: string[]; detail: string }[]
}

export interface Reply {
  id: string
  author: string
  body: string
  createdAt: number
}

export interface Comment {
  id: string
  /**
   * The branch being reviewed when this was written. One repository holds
   * reviews of many branches, and a comment belongs to exactly one of them.
   * The base is deliberately not part of it: the same finding holds whether
   * the branch is compared against origin/dev or origin/staging.
   */
  review: string
  /** commit sha the comment was made against, or 'all' for the whole range */
  commit: string
  filePath: string
  side: 'deletions' | 'additions'
  /** last line of the comment; for a range comment this is the end; 0 for the whole file */
  lineNumber: number
  /** first line when the comment covers several lines; absent for a single line */
  startLine?: number
  /** the commented code: one line, or every line of the range */
  lineContent: string
  /** up to three lines each side of it, which tell this code from another copy of the same lines */
  context?: { before: string[]; after: string[] }
  body: string
  /** who wrote it: unset for the reviewer, a name for an agent or a script posting through the API */
  author?: string
  /** draft = only you can see it, not yet submitted as part of a review */
  status: 'draft' | 'open' | 'resolved'
  createdAt: number
  replies: Reply[]
}

/** who last touched one line */
export interface Blame {
  sha: string
  author: string
  /** unix seconds */
  time: number
  summary: string
  /** the line is in the worktree but in no commit yet */
  uncommitted: boolean
}

/** what a question is about: a file, a line, or the code selected in it */
export interface AskContext {
  path: string
  side?: 'additions' | 'deletions'
  startLine?: number
  line?: number
  code?: string
}

/** a coding agent that can answer questions */
export type AgentId = 'claude' | 'codex' | 'agy'

/** one of them that this machine has */
export interface AskAgent {
  id: AgentId
  name: string
}

/** a model the signed-in account can use, as its agent lists it */
export interface AskModel {
  /** what the agent's `--model` takes; 'default' leaves the choice to the agent */
  value: string
  name: string
  description: string
  /** superseded by a newer one of its kind */
  older: boolean
}

/** one step of an answer, as the server streams it */
export type AskEvent =
  | { type: 'session'; id: string }
  | { type: 'text'; text: string }
  | { type: 'tool'; name: string; target: string }
  | { type: 'done' }
  | { type: 'error'; message: string }
