export interface Commit {
  sha: string
  short: string
  author: string
  date: number
  subject: string
}

export interface Patchset {
  /** 1-based round number, shown to the reviewer */
  n: number
  /** git tree object of the worktree at that moment */
  tree: string
  at: number
  label?: string
}

export interface Meta {
  repoName: string
  branch: string
  base: string | null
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
  /** commit sha the comment was made against, or 'all' for the whole range */
  commit: string
  filePath: string
  side: 'deletions' | 'additions'
  /** last line of the comment; for a range comment this is the end */
  lineNumber: number
  /** first line when the comment covers several lines; absent for a single line */
  startLine?: number
  /** the commented code: one line, or every line of the range */
  lineContent: string
  body: string
  /** draft = only you can see it, not yet submitted as part of a review */
  status: 'draft' | 'open' | 'resolved'
  createdAt: number
  replies: Reply[]
}
