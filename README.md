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
node dist/cli.js origin/dev # review your branch against origin/dev, plus the worktree
node dist/cli.js main..dev  # review a range
```

## Reading around a change

The diff carries only the changed hunks, so review-lods fetches both versions of
each file and rebuilds a whole-file diff in the background. That is what makes
the "N unmodified lines" separators expandable: click one to pull in the
surrounding code without leaving the review.

When you want the whole file rather than a window onto it, the **Whole file**
button in the file header shows every line at once. **Changes only** puts it
back. Shift-clicking a separator also expands that one gap completely.

Clicking a file header folds the file down to one line, and clicking that line
opens it again. Folding and viewed are separate: marking a file viewed folds
it, but opening it again to check something leaves it viewed.

## Keys

| key | action |
|-----|--------|
| `j` / `k` | next / previous file |
| `v` | mark current file viewed (collapses it) |
| `s` | split / unified |
| `e` | copy all comments as markdown |
| `n` / `p` | next / previous change block |
| `/` | filter files |
| `c` | comment on the current change (or the selected lines) |
| `m` | mark a review round |
| `S` | submit review (publish all drafts) |
| `?` | help |
| `⌘`+click | go to definition, or references when already on it |
| `⌥`+click | find references |
| right-click | menu: definition, references, copy location |
| hover | type info |
| `⌫` / `Esc` | back / close Reference panel |

## Following a symbol

`⌘`+click behaves the way VS Code does: it goes to the definition, and when you
are already standing on the definition it shows who uses it instead. One gesture
covers both directions, so there is nothing to remember.

`⌥`+click always asks for references. Right-clicking a symbol opens a menu with
both, plus copying its `file:line`, which is how you find the gestures in the
first place. The declaration is labelled in a references list so you can tell it
apart from the call sites.

## Change vs Reference

The centre column is the **change** (the MR): the diff you are reviewing,
commentable. The right-hand **Reference** panel (purple stripe, `REFERENCE`
badge) is read-only code you navigated to for context. It is never part of the
change and cannot be commented on. ⌘+click inside the Reference panel keeps
navigating; `⌫` walks back.

## Type checking

Off by default. A review is about the change, and a project's existing
diagnostics belong to whoever owns them, not to the reviewer. Turn it on with
`"diagnostics": true` in `.review-lods.json` and errors appear inline on changed
lines only, with a count in the file header. Definitions, references and hover
are always available and unaffected by this setting.

## Dependency environment (`.review-lods.json`)

Review-time navigation must see the same dependencies as development time, so
point the tool at them. Optional file in the repo root (or pass `-c file`):

```json
{
  "exclude": ["*.lock", "**/package-lock.json"],
  "collapseOver": 500,
  "diagnostics": false,
  "typescript": { "root": "packages/web", "tsconfig": ["tsconfig.app.json"] },
  "python": { "venv": ".venv" },
  "languages": {
    "go": { "command": ["gopls"], "extensions": [".go"] },
    "rust": { "command": ["rust-analyzer"], "extensions": [".rs"], "root": "crates/core" }
  }
}
```

- `exclude` — git pathspec globs kept out of the review entirely. Lockfiles and
  generated output otherwise dominate a diff: excluding `*.lock` on a real
  project cut the payload from 960 KB to 83 KB.
- `collapseOver` — files with more changed lines than this start collapsed
  behind a "Show anyway" control (default 500, `0` disables).
- `diagnostics` — show type errors on changed lines (default `false`).
- `typescript` — where the tsconfig(s) live. Default: every `tsconfig*.json` in the repo root.
- `python` — usually unnecessary. If the repository contains Python and
  `pyright-langserver` is on PATH, it is wired up automatically against the
  first environment it finds: the one activated in your shell (`VIRTUAL_ENV` or
  `CONDA_PREFIX`), then `.venv`, `venv`, `env`, `myenv` in the project. Set
  `venv` or `interpreter` only to override that.
- `languages` — any LSP server on stdio: `command`, `extensions`, optional `root`, `settings`, `env`.
  Same four operations (definition / references / hover / diagnostics) work for all of them.

The sidebar shows which interpreter each language server resolved to, so when
navigation misbehaves you can see what it is actually bound to.

Files with no configured language still diff and comment fine; symbol requests
return 501 explaining what is missing — for Python that is usually just
`npm i -g pyright`.

## Reviewing a branch

Name the base as a plain argument. There is no `--` separator; review-lods takes
a base, not raw git-diff arguments.

```bash
review-lods origin/dev
```

The comparison starts at the merge base, so commits that landed on `origin/dev`
after you branched stay out of your review. The sidebar lists your commits so you
can read them one at a time, and uncommitted work is included.

## Changing what you review

The base is a starting point, not a commitment: the `base` button in the sidebar
switches between the working tree and any branch or remote without restarting
the server.

## Review rounds

Press `m` to mark a review round. The worktree is hashed into a git tree object
through a throwaway index, so tracked and untracked files are captured and your
real index is untouched. The sidebar then offers `since N` views: what changed
after round N, rather than the whole diff again. `since:1..2` compares two rounds.

## Comments

To comment on several lines, press in the gutter and drag down. Releasing opens
the comment box for the lines you covered. Shift-clicking a second line number
does the same without dragging, and `c` comments on whatever is selected.

The comment box says what it will attach to, the thread is labelled with the
range, and the export quotes every line of it.

Threads fold to a single line: click the chevron to hide one you have read, or
the line itself to bring it back. Resolving a thread folds it away
automatically, and reopening unfolds it.

A new comment is a **draft**: yours alone, dashed border, hidden from the
markdown export. Press `S` to submit the review and publish every draft at once,
the way you send one round of feedback instead of a stream of half-thoughts.
Individual drafts can be submitted from the thread.

## Where a review is saved

Comments, review rounds and viewed progress live in one place outside the
repositories under review, so closing the server does not lose a half-finished
review and no project gets a state directory of its own:

```
~/.local/state/review-lods/<repo>-<hash>/
```

Nothing is cleaned automatically. Clear it when you decide the review is done:

```bash
review-lods --state       # where it is, and what is saved
review-lods --clear       # forget this repository's review
review-lods --clear-all   # forget every saved review
```

Set `REVIEW_LODS_STATE` to keep it somewhere else. State written by earlier
versions into `.git/review-lods` is migrated across on first run.

Viewed progress is tracked per view, so marking files off while reviewing a
round does not mark them off in the whole-range view.

API for agents (or scripts):

```
GET    /api/comments
POST   /api/comments                {filePath, side, lineNumber, lineContent, body, commit, status?}
PATCH  /api/comments/:id            {body?, status?: 'draft'|'open'|'resolved'}
POST   /api/comments/:id/replies    {body, author?}
DELETE /api/comments/:id
PUT    /api/base                    {base}           change what is reviewed
POST   /api/review/submit           → {published}     publish every draft
GET    /api/patchsets                                (rounds are in /api/meta)
POST   /api/patchsets               {label?}        mark a review round
GET    /api/export.md

GET    /api/lang/definition?path&line&col   → [{path, line, col, preview, name, kind}]
GET    /api/lang/references?path&line&col
GET    /api/lang/hover?path&line&col        → {text, docs}
GET    /api/lang/diagnostics?path           → [{line, col, message, code, severity}]
GET    /api/file?path                       → {path, text}   (worktree, repo-relative only)
```

`line` is 1-based, `col` is 0-based, positions refer to the new/worktree side.

Unknown paths under `/api/` answer 404 JSON, never the web page. A revision git
cannot resolve answers 400 with git's own message. Paths that leave the
repository are refused with 403.

## Agent skills

`skills/` holds two skills for coding agents:

- `review-lods-start` — launch a review and hand the URL over, then wait.
- `review-lods-finish` — read the submitted comments, apply the changes, reply,
  and resolve each thread.

## Tests

```bash
npm run check
```

Typechecks both projects, then runs `test.ts`: a real review against a throwaway
git repository covering diffs, review rounds, draft visibility, the HTTP surface,
and the path-escape guard.

## Why not diffx / GitLab MR

diffx is a fine worktree diff viewer but has no notion of commits or review
rounds, loses comments on restart, is mouse-first, and shows you a diff with no
way to look at the code around it. GitLab MRs have the review model right but
render slowly on large diffs.

review-lods takes the Gerrit/GitLab review model — commits, review rounds,
drafts submitted as one round of feedback — runs it locally on a fast renderer,
and adds the thing both of them lack: your editor's understanding of the code,
so you can jump to a definition while reviewing instead of guessing.
