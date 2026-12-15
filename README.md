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

- **Gerrit's review model, locally** — commits, review rounds (`m`), comments posted as you write them.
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

A running server keeps the code it started with, while the page is read from
disk on every load. After a rebuild the status strip says **restart lods** until
you do.

## Reading around a change

The diff carries only the changed hunks, so lods fetches both versions of
each file and rebuilds a whole-file diff in the background. That is what makes
the "N unmodified lines" separators expandable: click one to pull in the
surrounding code without leaving the review.

When you want the whole file rather than a window onto it, the whole-file
button in the file header (**Show every line of this file**) shows every line
at once. Pressing it again (**Show only the changes**) puts it
back. Shift-clicking a separator also expands that one gap completely.

Clicking a file header folds the file down to one line, and clicking that line
opens it again. Folding and viewed are separate: marking a file viewed folds
it, but opening it again to check something leaves it viewed.

Viewed means "I have read *this*", not "I have read this file". The worktree is
re-read while the review is open, so a file you ticked off and then edited comes
back unticked and unfolds itself, marked **changed since viewed** — the way
GitLab unticks a file that changed under a review. The explorer marks each one
with an amber dot and counts them under its title, so a review that says
`12 / 12 viewed` really means it.

A long file is read in sittings, so a file with several hunks carries a
**Mark hunk viewed** chip under each one. A ticked hunk dims, the file header
counts them with a ring (`3 of 7 hunks`),
and ticking the last one marks the file viewed. `h` ticks the hunk the cursor
is in and moves to the next change; with no cursor in a hunk it takes the first
unread one on screen. The explorer draws a file read part of the way as a ring
that fills hunk by hunk, and the review bar's meter moves part of a file for
it. A viewed file gets a green tick and its name steps back. A hunk's tick is kept under the lines it
changes rather than where they sit, so when the file is edited only the hunks
that changed come back unticked.

## Reviewing one part at a time

A branch that touches the UI, the server and the tests at once is often read
in passes. Press `o` (or the funnel button in the Files panel's title) for a
tree of every folder in the review, with a checkbox on each: uncheck
**Every file**, then check `src/ui`, and only the UI is left — in the diff, the
explorer and the viewed count. A folder that turns up in the diff later stays
out until you check it. **Hide tests** adds the usual test patterns
(`*.test.*`, `__tests__`, …) on top, and you can type your own globs. The scope
is saved with the review state, per worktree, so it survives restarts; a new
worktree of the same project starts from the scope you set last. With the scope narrowed, the
palette's **Mark every file shown as viewed** ticks the lot.

## The workbench

The window is laid out the way your editor is: an activity bar on the far left
switching the side panel between **Explorer**, **Rounds** and **Comments**, the
diff in the middle, and a status strip along the bottom carrying the branch, who
last touched the line the cursor is on, the current file's viewed tick, and a
warning if the server stops answering — a tab whose server was stopped should
not look alive.

Across the top, the **review bar** says what you are reviewing and how far
through it you are, and it stays put when the side panel is hidden:

- the base and the branch (`HEAD~2 → master + working tree`); click it to
  review against another branch or remote,
- the view: **All changes**, one commit, or **Since round N**, picked from a
  menu without opening the Rounds panel,
- the files and `+/−` in this view, a meter of how many are viewed (a file read
  part of the way moves it part of a file; click it to go to the next file not
  viewed), the open comments, and split / unified,
- **Finish review**, the one primary action: a panel with your progress and what
  is left, and the ways to end a pass — submit the drafts, mark a review round,
  or copy the unresolved comments as a prompt for a coding agent.

Colours, corners and type come from VS Code's own Light Modern and Dark Modern
themes, icons from Phosphor, and the code area defaults to Light+ / Dark+ —
pick any other syntax theme in settings (`,`).

A strip down the right edge is the overview ruler for the file you are reading,
as in VS Code: green and red for added and removed lines, blue for matches of
the text you have selected, yellow for comments, and a shaded box for what is
on screen. Click or drag on it to go there.

`⌘P` opens a file by name, `⌘⇧P` the command palette; every key below is in it.
`⌘B` hides the panel when the diff wants the width — so does clicking the icon
of the panel you are already in.

## Keys

| key | action |
|-----|--------|
| `j` / `k` | next / previous file |
| `v` | mark current file viewed (collapses it) |
| `h` | tick the hunk at the cursor viewed, go to the next change |
| `s` | split / unified |
| `t` | light / dark / follow the system |
| `a` | collapse / expand every file |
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

Treat a branch you review like a branch you open in your editor. Its
`.lods.json` chooses which `languages` commands run and with what `env`, and
pyright runs the project's own `.venv` interpreter. Review untrusted code with
`-c` pointing at a config of your own, and without a virtualenv in the
checkout.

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

The base is a starting point, not a commitment: the base and branch at the left
of the review bar (or **Base** in the Rounds panel) switch between the working
tree and any branch or remote without restarting the server.

## Review rounds

Press `m` to mark a review round. The worktree is hashed into a git tree object
through a throwaway index, so tracked and untracked files are captured and your
real index is untouched. The review bar's view menu and the Rounds panel then
offer **Since round N**: what changed after round N, rather than the whole diff
again. `since:1..2` compares two rounds.

## Comments

To comment on several lines, press in the gutter and drag down. Releasing opens
the comment box for the lines you covered. Shift-clicking a second line number
does the same without dragging, and `c` comments on whatever is selected.

The comment box says what it will attach to, and the thread is labelled with
the range. Lines under an unresolved comment are tinted in the gutter.

A comment is read as Markdown: code spans and fenced blocks, bold, italics,
links and lists. Underscores are left alone, since in a review they are names.
The comment box's **Preview** tab shows it the way the thread will.

Threads fold to a single line: click the chevron to hide one you have read, or
the line itself (or Enter on it) to bring it back. Resolving a thread folds it
away automatically, and reopening unfolds it.

A comment is posted as soon as you save it (`Shift+Enter` or `⌘Enter`).
Comments created through the API without a status are still **drafts**: dashed
amber border, published together with `S` (or **Finish review**) or one at a time
from the thread.

## Where a review is saved

Comments, review rounds and viewed progress live in one place outside the
repositories under review, so closing the server does not lose a half-finished
review and no project gets a state directory of its own:

```
~/.local/state/lods/<repo>-<hash>/
```

Progress and preferences are saved as you go, and a save that fails says so
rather than leaving a tick that is gone at the next reload.

Nothing is cleaned automatically. Clear it when you decide the review is done:

```bash
lods --state       # where it is, and what is saved
lods --clear       # forget this repository's review
lods --clear-all   # forget every saved review
```

Set `LODS_STATE` to keep it somewhere else. State written by earlier
versions into `.git/lods` is migrated across on first run.

Comments and review rounds belong to the branch they were written on, so
reviewing one feature branch after another in the same repository never mixes
the two: another branch's comments stay hidden, its rounds are numbered
separately, and submitting a review publishes only the drafts of the review you
are in. The base is deliberately not part of that key — the same branch
reviewed against `origin/dev` and against `origin/staging` is one review, since
a finding on a line holds whichever integration branch you diff against.

Viewed progress is tracked per branch, base and view, so marking files off
while reviewing a round does not mark them off in the whole-range view, and
switching to another branch's review starts with nothing viewed. Each entry
records the *version* read — the path with the blob ids of both sides of its
diff — which is how an edit takes a tick back off. Progress saved by earlier
versions carried no version and is pinned to what is on screen on first run.

API for agents (or scripts):

```
GET    /api/comments                                 the current branch's review only
POST   /api/comments                {filePath, side, lineNumber, lineContent, body, commit, status?}
PATCH  /api/comments/:id            {body?, status?: 'draft'|'open'|'resolved'}
POST   /api/comments/:id/replies    {body, author?}
DELETE /api/comments/:id
PUT    /api/base                    {base}           change what is reviewed
POST   /api/review/submit           → {published}     publish every draft
GET    /api/patchsets               → [{review, n, tree, at, label?}]  this branch's rounds
POST   /api/patchsets               {label?}        mark a review round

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
