<div align="center">

<img src="docs/logo.svg" width="88" alt="lods">

# lods

**Code review like the old days — local, keyboard-first, in your terminal's browser.**

Commit by commit. Threads that survive a restart. Your editor's understanding of
the code, while you review it.

[![CI](https://github.com/gabinguo/lods/actions/workflows/ci.yml/badge.svg)](https://github.com/gabinguo/lods/actions/workflows/ci.yml)
[![npm](https://img.shields.io/npm/v/lods?color=%2358a6ff)](https://www.npmjs.com/package/lods)
[![license](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![node](https://img.shields.io/badge/node-%E2%89%A520-3fb950)](https://nodejs.org)

</div>

---

You write less code than you read now. Agents ship diffs faster than a GitHub PR
page can render them, and reviewing 4,000 lines in a browser tab that forgets
your comments on reload is not review — it is scrolling.

lods runs on your machine, over your git repo, with no account and no upload:

- **Gerrit's review model, locally** — commits, review rounds (`m`), drafts you submit as one round (`S`).
- **Go to definition while reviewing** — `⌘`+click any symbol. Real language servers: TypeScript in-process, Python, Go, Rust, anything on stdio.
- **Fast on huge diffs** — the renderer stays smooth where a MR page stalls; lockfiles get excluded, not rendered.
- **Reads around the change** — expand unmodified lines, or show the whole file, without leaving the review.
- **Keyboard-first** — `j` `k` `n` `p` `v` `c` `/`. Mouse optional.
- **Persistent state** — comments, rounds and viewed progress live outside the repo and survive restarts.
- **Agent-ready** — a plain HTTP API plus two skills, so your coding agent opens the review and applies your comments afterwards.

## Quick start

```bash
npx lods                 # review the worktree against HEAD
npx lods origin/dev      # review your branch against origin/dev
npx lods main..feature   # review a range
```

Install it for good:

```bash
npm i -g lods
lods
```

## From source

```bash
npm install
npm run dev            # server on :4747, Vite UI on :5173 (proxies /api)
npm run build && node dist/cli.js
```

## Reading around a change

The diff carries only the changed hunks, so lods fetches both versions of
each file and rebuilds a whole-file diff in the background. That is what makes
the "N unmodified lines" separators expandable: click one to pull in the
surrounding code without leaving the review.

When you want the whole file rather than a window onto it, the **Whole file**
button in the file header shows every line at once. **Changes only** puts it
back. Shift-clicking a separator also expands that one gap completely.

Clicking a file header folds the file down to one line, and clicking that line
opens it again. Folding and viewed are separate: marking a file viewed folds
it, but opening it again to check something leaves it viewed.

## The workbench

The window is laid out the way your editor is: an activity bar on the far left
switching the side panel between **Explorer**, **Rounds** and **Comments**, and
a status strip along the bottom carrying the branch, the `+/−` tally, viewed
progress, the drafts you have not submitted, and a warning if the server stops
answering — a tab whose server was stopped should not look alive. Colours, corners and type come
from VS Code's own Light Modern and Dark Modern themes, and the code area
defaults to Light+ / Dark+ — pick any other syntax theme in settings (`,`).

`⌘P` opens a file by name, `⌘⇧P` the command palette; every key below is in it.
`⌘B` hides the panel when the diff wants the width — so does clicking the icon
of the panel you are already in.

## Keys

| key | action |
|-----|--------|
| `j` / `k` | next / previous file |
| `v` | mark current file viewed (collapses it) |
| `s` | split / unified |
| `t` | light / dark / follow the system |
| `a` | collapse / expand every file |
| `e` | copy all comments as markdown |
| `n` / `p` | next / previous change block |
| `/` | filter files |
| `c` | comment on the current change (or the selected lines) |
| `m` | mark a review round |
| `S` | submit review (publish all drafts) |
| `,` | settings |
| `⌘B` | show / hide the side bar |
| `⌘P` | go to file |
| `⌘⇧P` / `F1` | command palette |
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
commentable. The right-hand **Reference** panel (teal stripe, `REFERENCE`
badge) is read-only code you navigated to for context. It is never part of the
change and cannot be commented on. ⌘+click inside the Reference panel keeps
navigating; `⌫` walks back.

## Type checking

Off by default. A review is about the change, and a project's existing
diagnostics belong to whoever owns them, not to the reviewer. Turn it on with
`"diagnostics": true` in `.lods.json` and errors appear inline on changed
lines only, with a count in the file header. Definitions, references and hover
are always available and unaffected by this setting.

## Settings

Everything the reviewer can change lives behind the gear at the foot of the
activity bar, or `,`. Appearance, syntax colours, the review base, the collapse threshold and
type errors are all there.

Two kinds of setting sit in that panel and it says which is which. Appearance
is yours, remembered in this browser. The collapse threshold and type errors
have a project answer in `.lods.json` that is committed and shared;
changing one in the panel overrides it for you only, says so, and offers the
way back to the project value.

Syntax colours are chosen per appearance mode, the way an editor does it: one
theme for light, one for dark, from the 63 that ship with the renderer —
Dark+, Monokai, Dracula, One Dark Pro, Nord, Tokyo Night, Solarized, Gruvbox,
Catppuccin and the rest. They load on demand, so the choice costs nothing until
you make it. The default pair is VS Code's own Light+ and Dark+, so the code
reads the way it does in the editor; the GitHub High Contrast pair is there for
a long session, being the one built to clear 4.5:1 on a tinted diff row.

## Dependency environment (`.lods.json`)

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

Name the base as a plain argument. There is no `--` separator; lods takes
a base, not raw git-diff arguments.

```bash
lods origin/dev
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
~/.local/state/lods/<repo>-<hash>/
```

Nothing is cleaned automatically. Clear it when you decide the review is done:

```bash
lods --state       # where it is, and what is saved
lods --clear       # forget this repository's review
lods --clear-all   # forget every saved review
```

Set `LODS_STATE` to keep it somewhere else. State written by earlier
versions into `.git/lods` is migrated across on first run.

Viewed progress is tracked per branch, base and view, so marking files off
while reviewing a round does not mark them off in the whole-range view, and
switching to another branch's review starts with nothing viewed.

API for agents (or scripts):

```
GET    /api/comments
POST   /api/comments                {filePath, side, lineNumber, lineContent, body, commit, status?}
PATCH  /api/comments/:id            {body?, status?: 'draft'|'open'|'resolved'}
POST   /api/comments/:id/replies    {body, author?}
DELETE /api/comments/:id
PUT    /api/base                    {base}           change what is reviewed
POST   /api/review/submit           → {published}     publish every draft
GET    /api/patchsets               → [{n, tree, at, label?}]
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

- `lods-start` — launch a review and hand the URL over, then wait.
- `lods-finish` — read the submitted comments, apply the changes, reply,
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

lods takes the Gerrit/GitLab review model — commits, review rounds,
drafts submitted as one round of feedback — runs it locally on a fast renderer,
and adds the thing both of them lack: your editor's understanding of the code,
so you can jump to a definition while reviewing instead of guessing.
