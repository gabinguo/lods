# review-lods

Local, keyboard-first code review for git. Review like the old days: commit by
commit, with threads that persist, in a UI that stays fast on big diffs.

Built for humans reviewing AI-written code. Not a linter, not an AI reviewer.

## Run

```bash
npm install
npm run dev            # server on :4747, Vite UI on :5173 (proxies /api)
```

Or build and use as a CLI in any repo:

```bash
npm run build
node dist/cli.js            # review worktree vs HEAD
node dist/cli.js main       # review every commit since main, plus the worktree
node dist/cli.js main..dev  # review a range
```

## Keys

| key | action |
|-----|--------|
| `j` / `k` | next / previous file |
| `v` | mark current file viewed (collapses it) |
| `s` | split / unified |
| `e` | copy all comments as markdown |
| `?` | help |

## Comments

Stored in `.git/review-lods/comments.json`: survive restarts, never committed.

API for agents (or scripts):

```
GET    /api/comments
POST   /api/comments                {filePath, side, lineNumber, lineContent, body, commit}
PATCH  /api/comments/:id            {body?, status?: 'open'|'resolved'}
POST   /api/comments/:id/replies    {body, author?}
DELETE /api/comments/:id
GET    /api/export.md
```

## Why not diffx / GitLab MR

diffx is a fine worktree diff viewer but has no notion of commits, loses
comments on restart, and is mouse-first. GitLab MRs have the model right but
render slowly on large diffs. review-lods takes the Gerrit/GitLab review model
and runs it locally with a fast renderer.
