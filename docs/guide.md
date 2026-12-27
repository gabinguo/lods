# The lods guide

Everything lods does, in the order you are likely to need it. New here? Start with the [README](../README.md).

- [Reviewing a branch](#reviewing-a-branch)
- [The workbench](#the-workbench)
- [Keys](#keys)
- [Comments](#comments)
- [Reading around a change](#reading-around-a-change)
- [Reviewing one part at a time](#reviewing-one-part-at-a-time)
- [Changing what you review](#changing-what-you-review)
- [Review rounds](#review-rounds)
- [Following a symbol](#following-a-symbol)
- [Change vs Reference](#change-vs-reference)
- [Files outside the change](#files-outside-the-change)
- [Asking an agent](#asking-an-agent)
- [Type checking](#type-checking)
- [Settings](#settings)
- [Dependency environment (`.lods.json`)](#dependency-environment-lodsjson)
- [Where a review is saved](#where-a-review-is-saved)

## Reviewing a branch

Name the base as a plain argument. There is no `--` separator; lods takes
a base, not raw git-diff arguments.

```bash
lods origin/dev
```

The comparison starts at the merge base, so commits that landed on `origin/dev`
after you branched stay out of your review. The sidebar lists your commits so you
can read them one at a time, and uncommitted work is included.

## The workbench

The review is a queue, and one file of it is on the page at a time. The side bar
says how many files are left and lists them in reading order, with the viewed
ones under a line of their own. Read the file, press **Viewed, next file** (or
`v`), and the next one opens with the cursor on its first change, ready to
read on with Space, Page Down or the arrows. When the last
file is viewed, the same button ends the review. A `v` too many is undone with `z`,
from the panel that opens at the end too.

Your place is kept. The line you are reading stays where it is when the file is
edited on disk, when you change the layout and when a panel opens beside it. A
file you left half read opens where you left it, each view comes back to the file
it was on, and a reload to the same line. When the open file leaves the change,
the review goes on with the next one, and says so; a comment you were writing on
it stays on the page, to copy or discard.

Reading one commit, the button goes on to the next commit instead: the newer ones
first, then any you passed over. With the scope narrowed, a commit is read once its files in the scope are, for that scope alone. The commit's message stands over its files, and
the view menu ticks the commits you have read. After the last one it ends the review.

- **The side bar**: the repository, the branch and what it is compared against
  (click to review against another branch or remote); the files left; the view
  (**All changes**, one commit, or **Since round N**); and the queue itself. A
  ring beside each file fills as you tick its hunks. The button at its foot
  switches to every comment and back.
  **View as tree**, over the queue, groups it by folder, each with its number of
  files: click a folder to fold it, or use `←` and `→` on it, and
  **Collapse folders** folds them all. lods remembers the choice.
- **Over the page**: the file's name and size, its comments, and what applies to
  every file: split or unified, **Ask**, and **Finish review**.
- **Finish review** opens a panel with your progress and what is left, and the
  ways to end a pass: submit the drafts, mark a review round, or copy the
  unresolved comments as a prompt for a coding agent, led by an optional summary
  written in the panel. Copying from here marks a round too, so what the agent
  changes can be read on its own.
- **Under the page**: the hunk you are in and who last touched the cursor's line,
  then the file that comes next and the button that goes there. A warning shows
  here if the server stops answering, a tick is not saved, or the diff no longer
  updates.

A lockfile, or a file with more changed lines than the limit in settings, says
how big it is instead of opening; `x` shows it anyway. Lockfiles come last in
the list. A changed picture is shown, old beside new. Any other file with no lines
to compare says what happened to it: renamed, a new mode, binary, or empty. An untracked text file over 1 MB is listed with its
size and opens in the Reference panel.

Colours, corners and type come from VS Code's own Light Modern and Dark Modern
themes, icons from Phosphor, and the code area defaults to Light+ / Dark+ —
pick any other syntax theme in settings (`,`).

A strip down the right edge is the overview ruler for the file you are reading,
as in VS Code: green and red for added and removed lines, blue for matches of
the text you have selected, yellow for comments, and a shaded box for what is
on screen. Click or drag on it to go there.

`⌘P` opens any file of the project by name or by path, the ones under review first, and goes to a line when one is given: paste `src/api.ts:40` from a terminal or a stack trace. `⌘⇧P` is the command palette; every key below is in it.
`⌘B` hides the side bar when the diff wants the width.

The page always keeps room for its code. When the window is too narrow for every
open panel, the one asked for last is shown and the others wait: **Ask** and
**Reference** take turns first, then the side bar steps aside. A waiting panel
comes back as you left it when there is room again, or when you ask for it (`i`,
`⌘B`). The diff is one column beside Reference, or beside Ask when the page gets narrow.

## Keys

| key | action |
|-----|--------|
| `j` / `k` | next / previous file in the side bar's list, at the place you left it or its first change |
| `u` | next file not viewed |
| `⌫` | go back to where you were before a jump: `]`, a link in an answer, quick open. In the Reference panel, back there |
| `v` | mark the file viewed and open the next one; on a viewed file, take the tick away |
| `z` / `⌘Z` | take back the last tick of a file, a hunk or every file shown, and return to where it was made |
| `h` | tick the hunk at the cursor viewed, go to the next hunk not read, or to the next file after the last |
| `s` | split / unified |
| `t` | light / dark / follow the system |
| `x` | show / hide a large file |
| `n` / `p` | next / previous change block, on into the next file not viewed; `n` pages through a block longer than the screen |
| `↓` / `↑` | next / previous line; with `⇧`, pick several lines for `c` or `i` |
| `Space` / `⇧Space` | page down / up |
| `/` | filter files: `↵` opens the file found, `↓` / `↑` the next / previous one, `Esc` clears |
| `c` | comment on the current change block (or the lines or code you picked) |
| `i` | ask your agent about the change (or the selected code) |
| `r` / `e` | reply to / edit the comment `]` landed on |
| `R` | resolve or reopen it |
| `m` `m` | mark a review round (the first press asks) |
| `S` `S` | submit review (publish all drafts; the first press asks) |
| `w` | wrap long lines |
| `,` | settings |
| `⌘B` | show / hide the side bar |
| `⌘P` | go to file |
| `⌘⇧P` / `F1` | command palette |
| `?` | help |
| `⌘`+click | go to definition, or references when already on it |
| `⌥`+click | find references |
| right-click | menu: definition, references, comment, copy location |
| hover | type info |
| `⌫` / `Esc` | back in / close the Reference panel |

## Comments

After `n`, `c` covers the whole block of changed lines the cursor stands on; where
lines were replaced, that is the new ones. For anything narrower, pick the lines
first: `↓` and `↑` move the cursor one line, `⇧↓` and `⇧↑` take in several, and
clicking a line or selecting code does the same with the mouse. When the cursor
has been scrolled out of view, `c` takes the first change on screen.

With the mouse alone, press the blue button beside a line, or drag down from it to
cover several. Shift-clicking a second line number does the same without dragging.
The comment box says what it will attach to, and the thread is
labelled with the range; a comment on removed lines says `old line N`, since an
added line with the same number usually sits a row below.

What you type in a comment box is kept until it is posted: a file that changes
on disk, going to another file or reloading the page gives it back, beside the code
it was written on. Opening another box leaves one with text where it is. A file with
unsent writing has a pencil in the side bar, which leads back to it, and **Finish review** lists each one.
It lives in this tab, so closing the tab drops it. Escape or Cancel on a box with
text asks once (**Esc again to discard**) before throwing it away, and a save
that fails brings the box back with its text. Lines under an unresolved comment are tinted in the gutter.

A comment is read as Markdown: code spans and fenced blocks, bold, italics,
links and lists. Underscores are left alone, since in a review they are names.
The comment box's **Preview** tab shows it the way the thread will.

A thread stays with its code. When lines are added or removed above it, or the
file is renamed, it moves along; a comment keeps the few lines around it, so a
line that occurs many times is not mistaken for its twin. When the code itself
is rewritten or removed, the thread stays where that code was, marked
**Outdated**, with the code it was written about. When the file no longer reaches that far, it sits
on the last line of the file, or over the page once the file is empty or deleted. A comment on a line between
two hunks is counted over the page: **Show** there, or `]`, opens the whole file at it.

Comments on the new side show in **All changes** and in **Since round N** alike,
since both end at the working tree. Comments on a commit, and on the old side,
stay in the view they were written in.

When an agent replies or resolves, a toast says so. A thread that is still open
with someone else's reply last is marked **answered** in the side bar, and
counted there and in the tab's title until you answer or resolve it. Replying to
a resolved thread reopens it. The thread `]` landed on, or the one you just wrote, has a
blue border: it is the one `r`, `e` and `R` act on. `]` starts from the line you are reading.

Threads fold to a single line: click the chevron to hide one you have read, or
the line itself (or Enter on it) to bring it back. Resolving a thread folds it
away automatically, and reopening unfolds it.

A comment is posted as soon as you save it (`Shift+Enter` or `⌘Enter`).
Comments created through the API without a status are still **drafts**: dashed
amber border, published together with `S` (or **Finish review**) or one at a time
from the thread.

## Reading around a change

The diff carries only the changed hunks, so lods fetches both versions of
each file and rebuilds a whole-file diff in the background. That is what makes
the "N unmodified lines" separators expandable: click one to pull in the
surrounding code without leaving the review.

When you want the whole file rather than a window onto it, the whole-file
button over the page (**Show every line of this file**) shows every line
at once. Pressing it again (**Show only the changes**) puts it
back. Shift-clicking a separator also expands that one gap completely.

A viewed file stays in the list, under **Viewed**. Open it again to check
something and it stays viewed until you take the tick away.

Viewed means "I have read *this*", not "I have read this file". The worktree is
re-read while the review is open, so a file you ticked off and then edited comes
back unticked, in the list of files left, marked **changed since viewed** — the way
GitLab unticks a file that changed under a review. The side bar marks each one
with an amber dot and counts them, so a review that says it is done really is.

A long file is read in sittings, so a file with several hunks carries a
**Mark hunk viewed** chip under each one. A ticked hunk dims, the bar over the page
counts them with a ring (`3 of 7 hunks`),
and ticking the last one marks the file viewed. `h` ticks the hunk the cursor
is in and moves to the next one not read, turning the page after the last; with no cursor in a hunk it takes the first
unread one on screen. It never takes a tick away: click the chip for that. A
file read part of the way, or changed since you viewed it, opens at its first
hunk not read. In the side bar a ring beside the file fills hunk by hunk. A viewed file gets a green tick and its name steps back. A hunk's tick is kept under the lines it
changes rather than where they sit, so when the file is edited only the hunks
that changed come back unticked.

## Reviewing one part at a time

A branch that touches the UI, the server and the tests at once is often read
in passes. Press `o` (or the funnel button over the file list) for a
tree of every folder in the review, with a checkbox on each: uncheck
**Every file**, then check `src/ui`, and only the UI is left — in the
list, the count and the way `v` and `n` move. A folder that turns up in the diff later stays
out until you check it. **Hide tests** adds the usual test patterns
(`*.test.*`, `__tests__`, …) on top, and you can type your own globs. The scope
is saved with the review state, per worktree, so it survives restarts; a new
worktree of the same project starts from the scope you set last. With the scope narrowed, the
palette's **Mark every file shown as viewed** ticks the lot, and
**Unview every file shown** takes every tick away, after asking, to read them again. `z` takes back either.

## Changing what you review

The base is a starting point, not a commitment: the repository and branch at the top
of the side bar switch between the working
tree and any branch or remote without restarting the server. Started again
without a base, lods compares with HEAD as always and offers the base you last
picked for that branch.

## Review rounds

Press `m` to mark a review round. The worktree is hashed into a git tree object
through a throwaway index, so tracked and untracked files are captured and your
real index is untouched. The view menu over the file list then
offers **Since round N**: what changed after round N, rather than the whole diff
again. `since:1..2` compares two rounds.

Mark the round before the changes you want to see on their own. Copying the
comments for an agent from **Finish review** does it for you, and so does the
`lods-finish` skill before its first edit. Marking again with nothing changed
keeps the round you have. The summary for the agent is cleared once it has been
copied and a round is marked, so it does not lead the next hand-off.

The copied prompt says where each comment sits, on which commit if it was written
on one, and how to reply to it and resolve it through the API below.

## Following a symbol

`⌘`+click behaves the way VS Code does: it goes to the definition, and when you
are already standing on the definition it shows who uses it instead. One gesture
covers both directions, so there is nothing to remember.

`⌥`+click always asks for references. Right-clicking a symbol opens a menu with
both, plus copying its `file:line`, which is how you find the gestures in the
first place. The declaration is labelled in a references list so you can tell it
apart from the call sites.

Lookups answer from the working tree. In a commit or a round, or on the old side
of the diff, lods first finds the clicked line there; when the line is gone, it
says so instead of looking up whatever sits on that number now.

## Change vs Reference

The centre column is the **change** (the MR): the diff you are reviewing,
commentable. The right-hand **Reference** panel (teal stripe, `REFERENCE`
badge) is read-only code you navigated to for context. It cannot be commented
on. When the file is one this review changes, the panel says so and a button
opens the same line in the diff. ⌘+click inside the Reference panel keeps
navigating; `⌫` walks back. `⌘F` searches the panel's file when you opened it by
name or last clicked in it, and the diff otherwise.

## Files outside the change

A review often needs a file the branch never touched. `⌘P` finds it by name
under **Rest of the project**, and the folder button over the file list opens
**Project files**, the whole repository as a tree with its own search. A file in
the review opens as its diff; any other opens read-only in the Reference panel,
beside the diff, with go-to-definition working inside it. It shows the working
tree, whichever commit or round is on the page. Ignored files are not listed.

## Asking an agent

Press `i`, or **Ask** over the page, to ask about the change without leaving
it. Select code first to ask about those lines; otherwise the question carries
the line the cursor is on, or the file being read. The chip in the box says
which, and its × leaves it out. A path in an answer is a link to that line: in
the diff for a file in the review, unfolding the file when the line is not part
of a change, and in the Reference panel for any other file of the project. The
review's keys work while the panel is open, except when you are typing in it.

The answers come from a coding agent on your PATH, on the account it is signed
in with, so each question counts towards that account's usage:

| agent | command | another path |
|---|---|---|
| [Claude Code](https://claude.com/claude-code) | `claude` | `LODS_CLAUDE` |
| [Codex](https://developers.openai.com/codex/cli) | `codex` | `LODS_CODEX` |
| [Antigravity](https://antigravity.google) | `agy` | `LODS_AGY` |

With more than one installed, pick it in the panel's title; the choice is
remembered. A conversation belongs to one agent, so switching starts a new one.
The question, the diff on screen and any file the agent opens to answer are sent
to the company behind it. Nothing is sent until you ask.

No agent can edit your files, and the settings, hooks and MCP servers of the
branch under review are ignored. How each is held to that differs:

- **Claude Code** runs in its restricted mode with three tools: read, search and
  list files, inside the repository only. It cannot run commands or reach the
  network. Your own Claude Code settings are ignored too.
- **Codex** reads by running shell commands, in a sandbox that cannot write or
  reach the network. It can read the repository and the system's own files, such
  as `/etc` and installed programs, but not your home folder. Your `config.toml`
  is ignored; your own `~/.codex/AGENTS.md` is not. Tried on macOS only so far.
- **Antigravity** has one tool, which opens a file of the repository. It cannot
  search, so it works from a list of the paths and its answers can be thinner.
  Your own global hooks still run.

Pick the model under the question box. The list is what the agent offers your
account, read again each time the panel opens, and your choice is remembered for
each agent. The panel is off when lods listens on anything but loopback (`--host`),
since anyone who could open the page could spend your account.

**Comment** under an answer about some lines puts it in a comment box on them, to
cut down and post; select part of the answer first to take only that. Until you
post it, it is not part of the review.

A conversation is kept per branch for as long as the tab is open, with the
question you have not sent. An answer cut short by a reload keeps what had
arrived and offers **Try again**. After **Start a new conversation**, the last
one can be brought back until you ask something.

## Type checking

Off by default. A review is about the change, and a project's existing
diagnostics belong to whoever owns them, not to the reviewer. Turn it on with
`"diagnostics": true` in `.lods.json` and errors appear inline on changed
lines only, with a count in the file header. Definitions, references and hover
are always available and unaffected by this setting.

## Settings

Everything the reviewer can change lives behind the gear at the foot of the
side bar, or `,`. Appearance, syntax colours, the review base, the collapse threshold and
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
  behind a "Show anyway" control (default 500, `0` disables). Lockfiles
  (`package-lock.json`, `yarn.lock`, `Cargo.lock`, `go.sum`, …) always start
  collapsed: still in the review, a click away.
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

## Where a review is saved

Comments, review rounds and viewed progress live in one place outside the
repositories under review, so closing the server does not lose a half-finished
review and no project gets a state directory of its own:

```
~/.local/state/lods/<repo>-<hash>/
```

Progress and preferences are saved as you go. A tick the server did not take is
sent again until it does, and the bar under the page says how many are waiting
(**2 changes not saved**). Two tabs on one review add to the same progress, and
a tab you come back to reads what the other ticked.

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

Viewed progress is tracked per branch, base and view, and switching to another
branch's review starts with nothing viewed. A file marked off in a round or a
commit is marked off in **All changes** too when that leaves nothing of it
unread: you had viewed the version it starts from, or the file is new there. Taking
that tick away again undoes only what it added. Each entry
records the *version* read — the path with the blob ids of both sides of its
diff — which is how an edit takes a tick back off. Progress saved by earlier
versions carried no version and is pinned to what is on screen on first run.

Scripts and agents can do all of this over [HTTP](api.md).
