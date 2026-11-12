/**
 * Smallest thing that fails if the review logic breaks: run a real review
 * against a throwaway git repo. `npm test`.
 */
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, mkdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const repo = mkdtempSync(join(tmpdir(), 'lods-test-'))
const git = (...args: string[]) => execFileSync('git', args, { cwd: repo, encoding: 'utf-8', stdio: 'pipe' })
const write = (rel: string, text: string) => {
  mkdirSync(join(repo, rel, '..'), { recursive: true })
  writeFileSync(join(repo, rel), text)
}

process.chdir(repo)
// Keep the test's review state out of the developer's real one, and out of the
// repository under review, which is the property being asserted below.
const stateHome = mkdtempSync(join(tmpdir(), 'lods-state-'))
process.env.LODS_STATE = stateHome
git('init', '-q')
git('config', 'user.email', 't@x')
git('config', 'user.name', 't')
write('a.ts', 'export const one = 1\n')
git('add', '-A')
git('commit', '-qm', 'first')

const { rangeDiff, treeDiff, worktreeTree, readWorktreeFile, listCommits, listRefs, GitError } = await import('./src/git.js')
const { CommentStore, PatchsetStore } = await import('./src/store.js')
const { clearState, listState } = await import('./src/state.js')
const { createApp } = await import('./src/server.js')

// --- diff of the worktree, including untracked files ---
write('a.ts', 'export const one = 2\n')
write('new.txt', 'hello\n')
const patch = rangeDiff(null)
assert.match(patch, /a\.ts/, 'changed file must appear in the diff')
assert.match(patch, /new\.txt/, 'untracked file must appear in the diff')
// An untracked file has no id in the object database, so its patch carries one
// we compute. It has to follow the content: anything keyed on the diff's object
// ids — viewed progress, the whole-file cache — cannot tell two versions of an
// untracked file apart if this is a constant.
const untrackedIndex = () => /new\.txt\n.*\nindex \S+\.\.(\S+)/.exec(rangeDiff(null))?.[1]
const firstId = untrackedIndex()
assert.ok(firstId && !/^0+$/.test(firstId), 'an untracked file gets a real object id')
write('new.txt', 'hello again\n')
assert.notEqual(untrackedIndex(), firstId, 'editing an untracked file changes that id')
write('new.txt', 'hello\n')
assert.equal(untrackedIndex(), firstId, 'and the same content gives the same id back')

// --- review rounds: snapshot, then only later edits show up ---
const before = git('status', '--short')
const tree1 = worktreeTree()
assert.equal(git('status', '--short'), before, 'snapshotting must not touch the real index')
write('later.txt', 'added after the round\n')
const since = treeDiff(tree1)
assert.match(since, /later\.txt/, 'file added after the round must show')
assert.doesNotMatch(since, /a\.ts/, 'file already reviewed must not show again')
const tree2 = worktreeTree()
assert.equal(treeDiff(tree1, tree2), since, 'round-to-round diff must match round-to-worktree here')

// --- patchsets: numbering and old-format migration ---
const psFile = join(repo, 'ps.json')
writeFileSync(psFile, JSON.stringify({ tree: tree1, at: 1 })) // the pre-patchset file format
const ps = new PatchsetStore(psFile, 'feat')
assert.equal(ps.forReview('feat').length, 1, 'old single-snapshot file must migrate')
assert.equal(ps.add('feat', tree2).n, 2, 'rounds number upward')
assert.equal(ps.get('feat', 1)!.tree, tree1)
assert.equal(new PatchsetStore(psFile, 'feat').latest('feat')!.n, 2, 'rounds persist')
// Rounds belong to the branch they snapshot: another branch's review starts at
// one, and never sees a worktree tree that was never its own.
assert.equal(ps.forReview('other').length, 0, 'rounds do not leak to another branch')
assert.equal(ps.add('other', tree1).n, 1, 'each review numbers its rounds from one')
assert.equal(ps.latest('feat')!.n, 2, 'and that does not disturb the first review')

// --- comments: drafts stay private until submitted ---
const store = new CommentStore(join(repo, 'comments.json'), 'feat')
const draft = {
  id: 'c1', review: 'feat', commit: 'all', filePath: 'a.ts', side: 'additions' as const, lineNumber: 1,
  lineContent: 'export const one = 2', body: 'why the change?', status: 'draft' as const,
  createdAt: Date.now(), replies: [],
}
store.add(draft)
assert.equal(store.all()[0].status, 'draft', 'a new comment starts as a draft')
store.update('c1', { status: 'open' })
assert.equal(store.all()[0].status, 'open', 'submitting publishes it')

// --- HTTP surface: a comment posted through the API starts as a draft ---
const app = createApp({ clientDir: repo, base: null })
const post = await app.request('/api/comments', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ filePath: 'a.ts', side: 'additions', lineNumber: 1, body: 'from the api' }),
})
assert.equal(post.status, 201)
assert.equal((await post.json()).status, 'draft', 'API comments start as drafts')
const submitted = await (await app.request('/api/review/submit', { method: 'POST' })).json()
assert.equal(submitted.published, 1, 'submitting publishes the draft')

// a range comment keeps both ends through the API
const ranged = await app.request('/api/comments', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ filePath: 'a.ts', side: 'additions', startLine: 10, lineNumber: 12, lineContent: 'x\ny\nz', body: 'range' }),
})
assert.equal((await ranged.json()).startLine, 10, 'the range survives a round trip')
// a start at or past the end is a single-line comment, not a range
const single = await app.request('/api/comments', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ filePath: 'a.ts', side: 'additions', startLine: 12, lineNumber: 12, lineContent: 'x', body: 'one' }),
})
assert.equal((await single.json()).startLine, undefined, 'a one-line range is stored as a plain line')
// line 0 is a comment on the whole file, not a missing line
const whole = await app.request('/api/comments', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ filePath: 'a.ts', side: 'additions', lineNumber: 0, body: 'split this file' }),
})
assert.equal(whole.status, 201, 'a file comment is accepted')
assert.equal((await whole.json()).lineNumber, 0)
assert.equal((await (await app.request('/api/comments')).json())[0].status, 'open')

// --- comments written before reviews were scoped join the branch in progress ---
const legacyFile = join(repo, 'legacy.json')
writeFileSync(legacyFile, JSON.stringify([{ ...draft, review: undefined }]))
assert.equal(new CommentStore(legacyFile, 'feat').forReview('feat').length, 1, 'an unscoped comment joins the current review')

// --- path safety: the reference panel must not read outside the repo ---
assert.equal(readWorktreeFile('../../etc/passwd'), null, 'must refuse to escape the repo')
assert.equal(readWorktreeFile('/etc/passwd'), null, 'must refuse absolute paths outside the repo')
assert.equal(readWorktreeFile('a.ts'), 'export const one = 2\n')

// --- excludes keep generated files out of the review entirely ---
write('big.lock', 'generated\n'.repeat(50))
assert.match(rangeDiff(null), /big\.lock/, 'without an exclude the lockfile is reviewed')
assert.doesNotMatch(rangeDiff(null, ['*.lock']), /big\.lock/, 'excluded paths must not reach the client')
assert.match(rangeDiff(null, ['*.lock']), /a\.ts/, 'excluding one glob must not drop everything else')

// --- moved files read as renames, not as a delete plus an add ---
// Rename detection compares content, so the fixture needs enough of it to match on.
write('lib.ts', Array.from({ length: 20 }, (_, i) => `export const v${i} = ${i}`).join('\n') + '\n')
git('add', 'lib.ts')
git('commit', '-qm', 'lib')
mkdirSync(join(repo, 'moved'), { recursive: true })
git('mv', 'lib.ts', 'moved/lib.ts')
assert.match(rangeDiff(null), /rename from lib\.ts/, 'a move must be reported as a rename, not a delete plus an add')
git('mv', 'moved/lib.ts', 'lib.ts')

// --- git failures carry git's own words, for a 400 rather than a bare 500 ---
assert.throws(() => rangeDiff('no-such-ref-at-all'), (e: unknown) => e instanceof GitError && /no-such-ref-at-all/.test((e as Error).message))
assert.ok(listRefs().length > 0, 'the base picker needs refs to offer')

// --- unknown API routes must not answer with the web page ---
const missing = await app.request('/api/nope')
assert.equal(missing.status, 404, 'unknown API paths must 404, not serve index.html')
assert.match(missing.headers.get('content-type') ?? '', /json/, 'and must answer JSON, not HTML')

// --- a bad revision is the caller's mistake, not a server crash ---
const badRev = await app.request('/api/diff?commit=definitely-not-a-ref')
assert.equal(badRev.status, 400)
assert.match((await badRev.json()).error, /definitely-not-a-ref/, "git's explanation must reach the caller")
assert.equal((await app.request('/api/meta')).status, 200, 'the server survives bad input')

// --- language routes refuse to leave the repository ---
const escape = await app.request('/api/lang/definition?path=../../../etc/passwd&line=1&col=1')
assert.equal(escape.status, 403, 'traversal is a refusal, not a missing-language-server message')

// --- a web page must not be able to drive the server ---
const planted = join(stateHome, 'planted')
await app.request(`/api/diff?commit=${encodeURIComponent(`--output=${planted}`)}`)
assert.ok(!existsSync(planted), 'a revision from the query is never read as a git option')
assert.equal((await app.request('http://evil.example/api/comments')).status, 403, 'a rebound hostname is refused')
const crossSite = await app.request('/api/review/submit', { method: 'POST', headers: { Origin: 'http://evil.example' } })
assert.equal(crossSite.status, 403, 'a cross-origin write is refused')
const sameSite = await app.request('http://127.0.0.1:4747/api/comments', { headers: { Origin: 'http://127.0.0.1:4747' } })
assert.equal(sameSite.status, 200, 'the app itself is still answered')
writeFileSync(join(stateHome, 'secret'), 'outside\n')
symlinkSync(join(stateHome, 'secret'), join(repo, 'link'))
assert.equal(readWorktreeFile('link'), null, 'a symlink out of the repository is not followed')
assert.equal((await app.request('/api/file?path=link')).status, 404)
rmSync(join(repo, 'link'))

// --- the review base can be changed without restarting ---
git('add', '-A')
git('commit', '-qm', 'second-for-base')
const setBase = await app.request('/api/base', {
  method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ base: 'HEAD~1' }),
})
assert.equal(setBase.status, 200)
assert.equal((await (await app.request('/api/meta')).json()).base, 'HEAD~1', 'the new base sticks')
const badBase = await app.request('/api/base', {
  method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ base: 'not-a-branch' }),
})
assert.equal(badBase.status, 400, 'an unresolvable base is rejected with a reason')

// --- a review is per branch: another branch's comments and rounds stay hidden ---
// The same repository is reviewed one feature branch after another, and a
// comment left on the last one must not reappear on the next.
const reviewed = git('rev-parse', '--abbrev-ref', 'HEAD').trim()
const mine = await (await app.request('/api/comments')).json()
assert.ok(mine.length > 0, 'this branch has comments')
assert.equal(mine[0].review, reviewed, 'a comment records the branch it was written on')
await app.request('/api/patchsets', { method: 'POST' })
git('checkout', '-q', '-b', 'other-feature')
assert.deepEqual(await (await app.request('/api/comments')).json(), [], "another branch starts with no comments")
assert.deepEqual(await (await app.request('/api/patchsets')).json(), [], 'and with no review rounds')
assert.equal((await (await app.request('/api/review/submit', { method: 'POST' })).json()).published, 0, 'submitting here must not publish the other branch\'s drafts')
git('checkout', '-q', reviewed)
assert.equal((await (await app.request('/api/comments')).json()).length, mine.length, 'going back finds the review as it was')

// --- review state lives outside the repository and survives a restart ---
// git reports the resolved path, which on macOS differs from the temp dir name.
const realRepo = git('rev-parse', '--show-toplevel').trim()
const saved = listState().filter((r) => r.repoRoot === realRepo)
assert.equal(saved.length, 1, 'the repository has a saved review outside its own tree')
assert.ok(!saved[0].dir.startsWith(realRepo), 'state is kept out of the repository being reviewed')

const setViewed = await app.request('/api/viewed', {
  method: 'PUT', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ view: 'all', files: ['a.ts'] }),
})
assert.equal(setViewed.status, 200)
// a second app over the same repository sees the progress: closing the server
// and reopening it must not lose a long review
const reopened = createApp({ clientDir: repo, base: null })
assert.deepEqual(await (await reopened.request('/api/viewed')).json(), { all: ['a.ts'] }, 'viewed files survive a restart')

// --- the review scope survives a restart (each run is a new port, so a new
// browser origin), and a fresh worktree of the project starts from it ---
const narrowed = { rules: ['-', '+src'], hide: ['*.test.*'] }
const putScope = (a: typeof app, body: unknown) =>
  a.request('/api/scope', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
assert.equal((await putScope(app, { rules: 'src' })).status, 400, 'a malformed scope is refused')
assert.equal((await putScope(app, narrowed)).status, 200)
assert.deepEqual(await (await createApp({ clientDir: repo, base: null }).request('/api/scope')).json(), narrowed, 'the scope survives a restart')
const otherTree = join(tmpdir(), `lods-wt-${process.pid}`)
git('worktree', 'add', '-q', '--detach', otherTree)
process.chdir(otherTree)
const inWorktree = createApp({ clientDir: repo, base: null })
assert.deepEqual(await (await inWorktree.request('/api/scope')).json(), narrowed, 'a new worktree starts from the project scope')
assert.equal((await putScope(inWorktree, { rules: [], hide: [] })).status, 200)
process.chdir(repo)
assert.deepEqual(await (await createApp({ clientDir: repo, base: null }).request('/api/scope')).json(), narrowed, 'each worktree keeps its own scope')
git('worktree', 'remove', '--force', otherTree)

assert.equal(clearState(realRepo).length, 1, 'clearing forgets exactly one repository')
assert.equal(listState().filter((r) => r.repoRoot === realRepo).length, 0, 'and it is gone afterwards')
assert.deepEqual(await (await createApp({ clientDir: repo, base: null }).request('/api/viewed')).json(), {}, 'a cleared review starts empty')

// --- the overview ruler marks changed runs and selection matches at their real line numbers ---
{
  const { parsePatchFiles } = await import('@pierre/diffs')
  const { changeSpans, matchSpans } = await import('./src/ui/rulerSpans.js')
  const patch = [
    'diff --git a/r.ts b/r.ts', '--- a/r.ts', '+++ b/r.ts',
    '@@ -10,4 +10,5 @@', ' keep', '-old one', '+new one', '+new two', ' keep', ' keep',
    '@@ -40,2 +41,2 @@', ' tail', '-gone', '+here', '',
  ].join('\n')
  const [file] = parsePatchFiles(patch)[0].files
  assert.deepEqual(changeSpans(file).map((s) => `${s.kind}:${s.from}-${s.to}`), ['del:11-11', 'add:11-12', 'del:41-41', 'add:42-42'], 'changed runs land on their own side\'s line numbers')
  assert.deepEqual(matchSpans(file, 'new').map((s) => `${s.side}:${s.from}`), ['additions:11', 'additions:12'], 'a partial diff maps matches through its hunks')

  // find in file walks the lines the diff shows, in reading order, a context line once
  const { searchFile } = await import('./src/ui/find.js')
  const at = (term: string, matchCase = false) => searchFile(file, term, matchCase).map((h) => `${h.side}:${h.line}#${h.nth}`)
  assert.deepEqual(at('e'), ['additions:10#0', 'additions:10#1', 'deletions:11#0', 'additions:11#0', 'additions:11#1', 'additions:12#0',
    'additions:13#0', 'additions:13#1', 'additions:14#0', 'additions:14#1', 'deletions:41#0', 'additions:42#0', 'additions:42#1'], 'every occurrence, by its own side\'s line number')
  assert.deepEqual(at('KEEP'), ['additions:10#0', 'additions:13#0', 'additions:14#0'], 'case is ignored by default')
  assert.deepEqual(at('KEEP', true), [], 'and matched when asked')

  // a whole-file diff also finds unchanged lines between hunks, flagged so the card can show them
  const { parseDiffFromFile } = await import('@pierre/diffs')
  const lines = Array.from({ length: 30 }, (_, i) => `line ${i + 1}`)
  const changed = lines.map((l, i) => (i === 0 || i === 29 ? `${l} edited` : l))
  const whole = parseDiffFromFile({ name: 'w.ts', contents: lines.join('\n') + '\n' }, { name: 'w.ts', contents: changed.join('\n') + '\n' })
  const hits = (term: string) => searchFile(whole, term, false).map((h) => `${h.line}${h.gap ? ' gap' : ''}`)
  assert.deepEqual(hits('line 15'), ['15 gap'], 'an unchanged line far from any change is found')
  assert.deepEqual(hits('edited'), ['1', '30'], 'changed lines are not gaps')
  assert.deepEqual(hits('line 2'), ['2', ...Array.from({ length: 6 }, (_, i) => `${20 + i} gap`), '26', '27', '28', '29'], 'hunk and gap hits come in line order, each once')
}

// --- quick open matches the way an editor's does: letters in order, not a substring ---
const { score } = await import('./src/ui/fuzzy.js')
assert.ok(score('sidebar/Comment.tsx', 'sbcm') >= 0, 'initials scattered through a path still match')
assert.equal(score('sidebar/Comment.tsx', 'xyz'), -1, 'letters that are not all there do not match')
assert.ok(score('App.tsx', 'app') < score('src/wrapper.tsx', 'app'), 'a hit at the start ranks first')

// --- viewed progress is per file version, the way GitLab unticks a changed file ---
const { splitViewed, nextViewed, upgradeViewed, fileKey } = await import('./src/ui/viewed.js')
const asFile = (name: string, prev: string, next: string) =>
  ({ name, prevObjectId: prev, newObjectId: next }) as unknown as Parameters<typeof fileKey>[0]
const v1 = asFile('a.ts', 'aaa', 'bbb')
const v2 = asFile('a.ts', 'aaa', 'ccc') // the same file, edited since
const other = asFile('b.ts', 'ddd', 'eee')

const ticked = nextViewed([], [v1, other], 'a.ts', true)
assert.deepEqual(splitViewed(ticked, [v1, other]).viewed, new Set(['a.ts']), 'a file just ticked reads as viewed')
const after = splitViewed(ticked, [v2, other])
assert.deepEqual(after.viewed, new Set(), 'editing it takes the tick away')
assert.deepEqual(after.changed, new Set(['a.ts']), 'and says why, rather than looking never opened')
assert.deepEqual(splitViewed(ticked, [other]).changed, new Set(), 'a file this view does not show is neither')

const reticked = nextViewed(ticked, [v2, other], 'a.ts', true)
assert.equal(reticked.filter((e) => e.startsWith('a.ts:')).length, 1, 'reading it again replaces the stale entry')
assert.deepEqual(splitViewed(reticked, [v2, other]).viewed, new Set(['a.ts']), 'and the new version reads as viewed')
assert.deepEqual(splitViewed(nextViewed(reticked, [v2, other], 'a.ts', false), [v2, other]).changed, new Set(), 'unticking by hand is not a change to report')
assert.deepEqual(nextViewed(reticked, [other], 'b.ts', true).map((e) => e.split(':')[0]), ['b.ts'], 'entries for files no longer in the view are dropped')

// Progress saved before versions were recorded is a bare path.
assert.deepEqual(splitViewed(['a.ts'], [v1]).viewed, new Set(['a.ts']), 'a review already in progress keeps its ticks')
assert.deepEqual(upgradeViewed(['a.ts'], [v1]), [fileKey(v1)], 'and gets pinned to what is on screen')
assert.deepEqual(splitViewed(upgradeViewed(['a.ts'], [v1]), [v2]).changed, new Set(['a.ts']), 'so the next edit does untick it')

// --- the explorer's file icon reads the language off the name ---
const { fileIcon } = await import('./src/ui/fileIcon.js')
assert.equal(fileIcon('src/ui/App.tsx').label, 'TS', 'a known extension gets its language monogram')
assert.equal(fileIcon('src/ui/App.tsx').color, fileIcon('cli.ts').color, 'one language, one colour, whatever the extension')
assert.equal(fileIcon('a/b/tsconfig.server.json').label, '{}', 'the last dot wins, not the first')
assert.equal(fileIcon('Dockerfile').label, 'DK', 'a file with no extension is keyed on its whole name')
assert.equal(fileIcon('.gitignore').label, 'GI', 'a dotfile is named by its extension, not extended by it')
assert.equal(fileIcon('proto/wire.pest').label, 'PE', 'an unknown language still gets a monogram, not a blank')

// --- rounds are readable over HTTP, as the API reference says ---
assert.equal((await app.request('/api/patchsets')).status, 200, 'GET /api/patchsets answers')
assert.ok(Array.isArray(await (await app.request('/api/patchsets')).json()), 'and it is the list of rounds')

// --- the renderer writes a row's line number under either of two attributes ---
// Reading only data-line anchored comments to line 0 and cost ⌘+click its
// precision on half the rows; both walkers go through this one reader.
const { lineOf } = await import('./src/ui/diffDom.js')
const row = (dataset: Record<string, string>) => ({ dataset }) as unknown as HTMLElement
assert.equal(lineOf(row({ line: '42' })), 42, 'data-line is read')
assert.equal(lineOf(row({ columnNumber: '42' })), 42, 'data-column-number is read too')
assert.equal(lineOf(row({})), 0, 'a row with neither reports 0, not NaN')

// --- a file's +/- counts the changed lines, not the hunk's context ---
// The renderer's own header counts `additionLines`; the file list and the
// status bar used to count `additionCount`, which is the whole hunk, so the
// same change was quoted at three sizes.
const { diffStat, totalStat } = await import('./src/ui/diffStat.js')
const hunk = (add: number, del: number) => ({ additionLines: add, deletionLines: del, additionCount: add + 9, deletionCount: del + 9 })
const oneFile = { hunks: [hunk(3, 1), hunk(2, 0)] } as unknown as Parameters<typeof diffStat>[0]
assert.deepEqual(diffStat(oneFile), { add: 5, del: 1 }, 'context lines are not counted as changes')
assert.deepEqual(totalStat([oneFile, oneFile]), { add: 10, del: 2 }, 'and a total is the sum over the files')

// --- commit listing ---
assert.equal(listCommits('HEAD~1')[0].subject, 'second-for-base')

// --- blame of one line follows the view: worktree and base for the range, the commit and its parent for one commit ---
{
  write('blame.ts', 'x\ny\n')
  git('add', 'blame.ts')
  git('commit', '-qm', 'blame me')
  const sha = git('rev-parse', 'HEAD').trim()
  write('blame.ts', 'x\nchanged\n')
  const app = createApp({ clientDir: repo, base: null })
  const blame = async (q: string) => (await app.request(`/api/blame?${q}`)).json()
  assert.equal((await blame('path=blame.ts&line=1&side=additions&commit=all')).summary, 'blame me', 'an unchanged worktree line names its commit')
  assert.equal((await blame('path=blame.ts&line=2&side=additions&commit=all')).uncommitted, true, 'an edited worktree line is not committed yet')
  assert.equal((await blame('path=blame.ts&line=2&side=deletions&commit=all')).summary, 'blame me', 'the old side blames the base')
  assert.equal((await blame(`path=blame.ts&line=2&side=additions&commit=${sha}`)).summary, 'blame me', 'a commit view blames that commit')
  assert.equal(await blame('path=blame.ts&line=1&side=deletions&commit=since:1'), null, 'a review round has no old-side blame')
  assert.equal((await app.request('/api/blame?path=../x&line=1&side=additions')).status, 400, 'a path outside the repository is refused')
  assert.equal((await app.request('/api/blame?path=blame.ts&line=1&side=additions&commit=--output=x')).status, 400, 'a commit that is not an id is refused')
  git('checkout', '--', 'blame.ts')
}

process.chdir(tmpdir())
// --- review scope: folders in or out, deeper choices win, patterns hide on top ---
const { toggle, ruled, scoper, globRe, TEST_GLOBS } = await import('./src/ui/scope.js')
const onlyUi = toggle(toggle([], '', false), 'src/ui', true)
assert.ok(ruled(onlyUi, 'src/ui/App.tsx'), 'the folder checked back in is in')
assert.ok(!ruled(onlyUi, 'src/server.ts'), 'everything else is out')
assert.ok(!ruled(onlyUi, 'docs/new.md'), 'and a folder that turns up later stays out')
assert.deepEqual(toggle(onlyUi, '', true), [], 'checking everything clears the rules')
const noTests = toggle([], 'src/ui', false)
assert.deepEqual(toggle(noTests, 'src/ui', true), [], 'unchecking then rechecking leaves no rule behind')
assert.ok(ruled(toggle(noTests, 'src/ui/App.tsx', true), 'src/ui/App.tsx'), 'one file can come back out of an excluded folder')
assert.ok(globRe('*.test.*').test('src/ui/a.test.ts'), 'a slashless pattern matches at any depth')
assert.ok(globRe('__tests__').test('src/__tests__/a.ts'), 'a folder name hides what is under it')
assert.ok(!globRe('src/*.ts').test('src/ui/a.ts'), 'a single star stays in one folder')
assert.ok(globRe('src/**/*.ts').test('src/a.ts') && globRe('src/**/*.ts').test('src/ui/a.ts'), 'a double star crosses any number')
const keep = scoper({ rules: [], hide: TEST_GLOBS })
assert.ok(keep('src/ui/App.tsx') && !keep('src/ui/App.test.tsx') && !keep('tests/e2e.ts') && !keep('test.ts'), 'hiding tests keeps the code')

// --- copy for an AI agent: unresolved comments, located and quoted ---
const { agentPrompt } = await import('./src/ui/agentPrompt.js')
const base = { review: 'b', commit: 'all', side: 'additions' as const, createdAt: 0, replies: [] }
const prompt = agentPrompt([
  { ...base, id: '1', filePath: 'b.ts', lineNumber: 9, startLine: 7, lineContent: 'x()', body: 'rename x', status: 'open' },
  { ...base, id: '2', filePath: 'a.ts', lineNumber: 0, lineContent: '', body: 'split this file', status: 'draft', replies: [{ id: 'r', author: 'bob', body: 'ok', createdAt: 0 }] },
  { ...base, id: '3', filePath: 'a.ts', lineNumber: 3, lineContent: 'y', body: 'done already', status: 'resolved' },
], 'feat')
assert.ok(prompt.indexOf('## 1. a.ts\n') < prompt.indexOf('## 2. b.ts:7-9'), 'sorted by file, range and whole-file locations')
assert.ok(prompt.includes('```\nx()\n```') && prompt.includes('> reply from bob: ok'), 'quotes the code and the replies')
assert.ok(!prompt.includes('done already'), 'resolved comments are left out')
assert.equal(agentPrompt([], 'feat'), '', 'nothing to copy is empty')

rmSync(repo, { recursive: true, force: true })
rmSync(stateHome, { recursive: true, force: true })
console.log('all checks passed')
