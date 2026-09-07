---
name: review-lods-start
description: "Start a human code review session: launch the review-lods server so the user can read the diff and leave inline comments. Use when the user asks to review changes, wants to look over what you wrote, or invokes /review-lods-start."
user_invocable: true
---

# Start a review-lods session

The user reviews the code; you wait. Do not review the diff yourself unless asked.

## 1. Check the repository

review-lods needs a git repository. If the project is not one, say so and stop.

## 2. Pick what to review

| The user says | Run |
|---|---|
| "review my changes" (default) | `review-lods --no-open` |
| "review the work since main" | `review-lods main --no-open` |
| "review this branch" | `review-lods <base-branch> --no-open` |

Run it in the background and keep the port it prints. It is random unless you
pass `-p`. Prefer a fixed port so you can find it again:

```bash
review-lods --no-open -p 4747
```

If `review-lods` is not on PATH, run it from the checkout with `node dist/cli.js`.

## 3. Hand it over

Give the user the URL and stop working. Tell them:

- `⌘`+click a symbol for its definition, `⌥`+click for references
- `n` / `p` walk the change blocks, `v` marks a file viewed
- Comments are drafts until they press `S` (submit review)

Then wait. When they say they are done, run `/review-lods-finish`.

## Language intelligence

Definitions, references and type errors need the project's dependency
environment. If the user sees "no language server" or missing imports, add
`.review-lods.json` to the repo root:

```json
{ "typescript": { "root": "packages/web" }, "python": { "venv": ".venv" } }
```

For other languages add an entry under `languages` with the LSP command and the
file extensions it owns.
