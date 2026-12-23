# Contributing

Bug reports and small, focused pull requests are welcome. For a new feature,
open an issue first: lods stays small on purpose.

## Run it

```bash
npm install
npm run dev                          # server on :4747, page on :5173
npm run build && node dist/cli.js    # the way people run it
```

After a rebuild, restart the server: the page tells you when it is out of date.

## Test it

```bash
npm run check            # types, then a real review against a throwaway repository
npm run e2e              # the page itself, in a real headless Chrome
npm run e2e -- comment   # only the tests with "comment" in their name
```

The browser tests need Chrome (set `CHROME` if it is somewhere unusual), Node 22
and the full git history: they review this repository at one pinned commit. Each
one runs on its own copy with its own saved state, so your reviews are safe.

A change to how the page behaves comes with a browser test in `e2e/tests`.
`npm run demo` takes the README's pictures again; it needs `ffmpeg`.

## Style

- Comments start with a lowercase letter and say why, not what.
- A commit message is one line: `fix(comments): keep the draft when the file moves`.
- Words on screen are short and plain.
