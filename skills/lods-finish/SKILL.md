---
name: lods-finish
description: "Finish a code review: read the human's comments from the running lods server, apply the changes they asked for, reply to each, and resolve it. Use when the user says they are done reviewing or invokes /lods-finish."
user_invocable: true
---

# Act on a lods review

## 1. Read the comments

```bash
curl -s http://localhost:4747/api/comments
```

Use the port from the earlier `lods` output if it was not 4747.

Each comment carries `filePath`, `lineNumber`, `side` (`additions` = the new
version, `deletions` = the old one), `lineContent`, `body`, and `status`.
`lineNumber: 0` means the comment is on the whole file, with no line or `lineContent`.

**Only act on `status: "open"`.** A `draft` is a half-written thought the
reviewer has not submitted; leave it alone. A `resolved` one is already handled.

## 2. Work through each comment

Locate the code with `lineContent`, not the line number alone: the file may have
moved on since the comment was written.

Decide what the comment is:

- **A change request** — make the change.
- **A question** — answer it. Do not edit code to dodge a question.
- **Something you disagree with** — say why in the reply, and do not make the
  change. Then leave the thread open so the reviewer sees it. This is the one
  case where you do not resolve.

## 3. Reply, then resolve

```bash
curl -s -X POST http://localhost:4747/api/comments/<id>/replies \
  -H 'Content-Type: application/json' \
  -d '{"body": "Renamed to parsedToken.", "author": "agent"}'

curl -s -X PATCH http://localhost:4747/api/comments/<id> \
  -H 'Content-Type: application/json' \
  -d '{"status": "resolved"}'
```

The reviewer's browser picks this up within a few seconds while the tab is
in front of them, so they can watch progress as you work.

## 4. Close the loop

Report what you changed, what you answered, and anything you pushed back on.
Then tell the user to press `m` in lods to mark a review round: their next
pass can then show only what changed since, rather than the whole diff again.

## Whole-review export

For a summary of every submitted comment as markdown:

```bash
curl -s http://localhost:4747/api/export.md
```
