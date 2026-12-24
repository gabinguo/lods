# HTTP API

Everything the page does goes through a small HTTP API, so an agent or a script
can read the comments, answer them and mark rounds. lods listens on
`127.0.0.1` only unless you pass `--host`, and there is no login: anyone who can
reach the port can use it.

```bash
lods --no-open -p 4747
curl http://127.0.0.1:4747/api/comments
```

## Routes

```
GET    /api/comments                                 the current branch's review only
POST   /api/comments                {filePath, side, lineNumber, startLine?, lineContent, context?, body, commit, status?, author?}
                                                     lineContent is what lets the thread follow its code;
                                                     context is {before: [lines], after: [lines]} around it
PATCH  /api/comments/:id            {body?, status?: 'draft'|'open'|'resolved'}
POST   /api/comments/:id/replies    {body, author?}
DELETE /api/comments/:id
GET    /api/viewed                  → {view: [entry]}
PUT    /api/viewed                  {view, files: {path: entry|null}}   merged per file; a list replaces the view
PUT    /api/base                    {base}           change what is reviewed
POST   /api/ask                     {question, agent?, commit?, session?, context?, model?}   an answer, as server-sent events; agent is claude (the default), codex or agy
GET    /api/ask/agents              → [{id, name}], the agents this machine has
GET    /api/ask/models?agent=       → [{value, name, description, older}]
POST   /api/review/submit           → {published}     publish every draft
GET    /api/patchsets               → [{review, n, tree, at, label?}]  this branch's rounds
POST   /api/patchsets               {label?}        mark a review round; with no label and nothing changed, answers the latest one with `same: true`

GET    /api/lang/definition?path&line&col   → [{path, line, col, preview, name, kind}]
GET    /api/lang/references?path&line&col
GET    /api/lang/hover?path&line&col        → {text, docs}
GET    /api/lang/diagnostics?path           → [{line, col, message, code, severity}]
GET    /api/image?path&oid&commit?             one side of a changed picture, by its blob id in the diff
GET    /api/files                           → every project file, tracked or untracked, minus ignored
GET    /api/file?path                       → {path, text}   (worktree, repo-relative only)
```

`line` is 1-based, `col` is 0-based, positions refer to the new/worktree side.

Unknown paths under `/api/` answer 404 JSON, never the web page. A revision git
cannot resolve answers 400 with git's own message. Paths that leave the
repository are refused with 403.
