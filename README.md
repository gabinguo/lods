<div align="center">

<img src="https://raw.githubusercontent.com/gabinguo/lods/main/docs/logo.svg" width="72" alt="">

# lods

### review **L**ike **O**ld **D**ay**S**

**Your agent wrote 4,000 lines. Now read them, one file at a time.**

Local, keyboard-first code review for git. One file at a time, comments that
follow their code, go to definition, and a loop your coding agent can close.

[![CI](https://github.com/gabinguo/lods/actions/workflows/ci.yml/badge.svg)](https://github.com/gabinguo/lods/actions/workflows/ci.yml)
[![Coverage](https://img.shields.io/endpoint?url=https%3A%2F%2Fraw.githubusercontent.com%2Fgabinguo%2Flods%2Fbadges%2Fcoverage.json)](https://github.com/gabinguo/lods/actions/workflows/ci.yml)
[![npm](https://img.shields.io/npm/v/%40guokp%2Flods?color=0f62d6)](https://www.npmjs.com/package/@guokp/lods)
[![License: MIT](https://img.shields.io/badge/license-MIT-0f62d6)](LICENSE)
[![Node 20+](https://img.shields.io/badge/node-20%2B-1a7f37)](https://nodejs.org)

<img src="https://raw.githubusercontent.com/gabinguo/lods/main/docs/media/demo.gif" width="100%" alt="Marking two files viewed, commenting on a retry loop with no upper limit, an agent fixing it and replying, then asking Claude a question about the change">

</div>

## Try it

In any git repository:

```bash
npx @guokp/lods          # what you have not committed yet
npx @guokp/lods main     # everything on this branch since main
```

Your browser opens on the first file. Press `v` when you have read it, `c` to
comment, `?` for the rest. No account, and nothing is uploaded.
To keep it: `npm install -g @guokp/lods`, then run `lods`.

## Why

Reading code is the job now, and the tools for it did not keep up. A pull
request page needs a push first, slows down on the diffs that need the most
care, and cannot take you to a definition. lods runs on your machine, before
anything is pushed.

## The name

Review, **l**ike **o**ld **d**ay**s**. Before the endless page of diffs there
was a printout, a pen and a quiet half hour. You read one file, wrote in the
margin, turned the page. When the last one was done, you were done.

lods brings that back, and keeps what the old days did not have: your editor's
understanding of the code, comments that move with it, and an agent to do the
corrections.

## What you get

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/gabinguo/lods/main/docs/media/review-dark.png">
  <img src="https://raw.githubusercontent.com/gabinguo/lods/main/docs/media/review-light.png" alt="A review: the files left on the left, one new file on the page, and a comment thread an agent has answered">
</picture>

**A queue, not a wall.** The side bar counts what is left. One file is on the
page, and `v` marks it read and opens the next. Close the tab, come back
tomorrow: it remembers.

**Comments that follow their code.** Lines move while you review. The thread
moves with them, and says **Outdated**, with the original line, once that code
has been rewritten.

**Your editor's understanding.** `⌘`-click goes to the definition, or to every
use when you are already there. TypeScript works out of the box, Python when
`pyright` is installed, and any language server you point it at.

**A loop with your agent.** Hand your comments to a coding agent in one copy. It
fixes, replies and resolves while you watch, and **Since round 1** then shows
only what it changed.

**Your agent, beside the diff.** Press `i` to ask about a line, a file or the
whole change. It runs on your own [Claude Code](https://claude.com/claude-code),
[Codex](https://developers.openai.com/codex/cli) or
[Antigravity](https://antigravity.google), can read the repository, and can
change nothing.

**Quick on big changes.** Turning to a 6,000-line file takes about 15 ms on a
laptop. Syntax colours are worked out in the background.

## The keys that matter

| key | |
|---|---|
| `v` | viewed, next file (`z` takes it back) |
| `n` `p` | next, previous change |
| `c` | comment on the change, the line or the selection |
| `]` `[` | next, previous comment |
| `⌘P` | open any file of the project |
| `i` | ask your agent |
| `?` | every other key |

On Windows and Linux, `Ctrl` stands in for `⌘`.

## With a coding agent

`skills/` holds two skills for Claude Code and agents that read the same format.
**lods-start** opens the review for you and waits. **lods-finish** reads your
comments, does the work, answers each thread and tells you what to look at
again. Copy them where your agent keeps its skills:

```bash
git clone https://github.com/gabinguo/lods
cp -r lods/skills/* ~/.claude/skills/
```

Any other tool can use the [HTTP API](docs/api.md).

## Private by default

lods listens on `127.0.0.1`, has no telemetry, and keeps your review outside the
repository, in `~/.local/state/lods`. Two things to know:

- **Ask** sends your question, the diff and the files the agent opens to the
  company behind the agent you picked, through your own account with it. Nothing
  is sent until you ask.
- A branch can carry a `.lods.json` that starts language servers. Treat it like
  opening that branch in your editor. [How to review code you do not trust](docs/guide.md#dependency-environment-lodsjson).

## More

- [The guide](docs/guide.md): every feature, key and setting
- [HTTP API](docs/api.md)
- [Contributing](CONTRIBUTING.md): how to run it, test it and send a change

lods is an independent project, not affiliated with Anthropic, Gerrit or GitHub.

[MIT](LICENSE)
