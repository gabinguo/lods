<img src="docs/media/hero.png" width="100%" alt="lods. Your agent wrote 4,000 lines. Get a pen. The lods review page, marked up in red pen: 4 files to go, you catch the bug, your agent fixes it, next file, then done.">

<div align="center">

[![npm](https://img.shields.io/npm/v/%40guokp%2Flods?color=0f62d6)](https://www.npmjs.com/package/@guokp/lods)
[![CI](https://github.com/gabinguo/lods/actions/workflows/ci.yml/badge.svg)](https://github.com/gabinguo/lods/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-0f62d6)](LICENSE)

**Catch what your agent got wrong, before you push it.**

lods opens your git changes in the browser, one file at a time.
Read, comment, let your agent fix it.

</div>

In any git repository, with Node 20 or later:

```bash
npx @guokp/lods          # what you have not committed yet
npx @guokp/lods main     # everything on this branch since main
```

Your browser opens on the first file. Press `v` when you have read it, `c` to
comment, `?` for the rest. No account, and nothing is uploaded.
To keep it: `npm install -g @guokp/lods`, then run `lods`.

## See a review

<img src="docs/media/demo.gif" width="100%" alt="Commenting on a retry loop with no upper limit, an agent fixing it and replying, then marking the last two files viewed until the review says Done">

## Why it helps

<table>
<tr>
<td width="50%" valign="top">
<img src="docs/media/note-count.png" width="100%" alt="The side bar says 4 files left of 5. In red pen: it counts down">
<br><b>You reach the end.</b> One file is on the page, and the side bar counts what is left. Close the tab, come back tomorrow: it remembers.
</td>
<td width="50%" valign="top">
<img src="docs/media/note-outdated.png" width="100%" alt="A comment marked Outdated, with the original line. In red pen: code changed">
<br><b>Your comments do not get lost.</b> They follow their code when lines move, and say <b>Outdated</b>, with the original line, once it is rewritten.
</td>
</tr>
<tr>
<td width="50%" valign="top">
<img src="docs/media/note-lookup.png" width="100%" alt="A function name circled in the code. In red pen: where is it used?">
<br><b>You can look things up.</b> <code>⌘</code>-click goes to the definition, or to every use when you are already there. TypeScript works out of the box, Python when <code>pyright</code> is installed, and any language server you point it at.
</td>
<td width="50%" valign="top">
<img src="docs/media/note-fixed.png" width="100%" alt="An agent's reply under a comment. In red pen: fixed, and it told me">
<br><b>Your agent does the corrections.</b> Hand it your comments in one copy. It fixes, replies and resolves while you watch, and <b>Since round 1</b> then shows only what it changed.
</td>
</tr>
</table>

**Not sure about a line? Ask.** Press `i` to ask about a line, a file or the
whole change. It runs on your own [Claude Code](https://claude.com/claude-code),
[Codex](https://developers.openai.com/codex/cli) or
[Antigravity](https://antigravity.google), can read the repository, and can
change nothing.

## The name

Review, **l**ike **o**ld **d**ay**s**. Before the endless page of diffs there
was a printout, a pen and a quiet half hour. You read one file, wrote in the
margin, turned the page. When the last one was done, you were done.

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

Two skills, for Claude Code and agents that read the same format, close the
loop. **lods-start** opens the review for you and waits. **lods-finish** reads
your comments, does the work, answers each thread and tells you what to look at
again.

<details>
<summary><b>Install the skills</b></summary>

Copy them where your agent keeps its skills:

```bash
git clone https://github.com/gabinguo/lods
cp -r lods/skills/* ~/.claude/skills/
```

</details>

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
