export interface Commit {
  sha: string
  short: string
  author: string
  date: number
  subject: string
}

export interface Meta {
  repoName: string
  branch: string
  base: string | null
  commits: Commit[]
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
  lineNumber: number
  lineContent: string
  body: string
  status: 'open' | 'resolved'
  createdAt: number
  replies: Reply[]
}
