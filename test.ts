/**
 * Smallest thing that fails if the review logic breaks: run a real review
 * against a throwaway git repo. `npm test`.
 */
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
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
const { CommentStore, PatchsetStore, toMarkdown } = await import('./src/store.js')
const { clearState, listState } = await import('./src/state.js')
const { createApp } = await import('./src/server.js')

// --- diff of the worktree, including untracked files ---
write('a.ts', 'export const one = 2\n')
write('new.txt', 'hello\n')
const patch = rangeDiff(null)
assert.match(patch, /a\.ts/, 'changed file must appear in the diff')
assert.match(patch, /new\.txt/, 'untracked file must appear in the diff')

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
const ps = new PatchsetStore(psFile)
assert.equal(ps.all().length, 1, 'old single-snapshot file must migrate')
assert.equal(ps.add(tree2).n, 2, 'rounds number upward')
assert.equal(ps.get(1)!.tree, tree1)
assert.equal(new PatchsetStore(psFile).latest()!.n, 2, 'rounds persist')

// --- comments: drafts stay private until submitted ---
const store = new CommentStore(join(repo, 'comments.json'))
const draft = {
  id: 'c1', commit: 'all', filePath: 'a.ts', side: 'additions' as const, lineNumber: 1,
  lineContent: 'export const one = 2', body: 'why the change?', status: 'draft' as const,
  createdAt: Date.now(), replies: [],
}
store.add(draft)
assert.doesNotMatch(toMarkdown(store.all()), /why the change/, 'drafts must not be exported')
store.update('c1', { status: 'open' })
assert.match(toMarkdown(store.all()), /why the change/, 'submitted comments are exported')
assert.match(toMarkdown(store.all()), /\+ export const one = 2/, 'export carries the reviewed line')

// --- a comment can cover a range of lines, and the export quotes all of them ---
store.add({
  ...draft, id: 'c2', status: 'open', startLine: 10, lineNumber: 12,
  lineContent: 'const a = 1\nconst b = 2\nconst c = 3',
})
const rangeMd = toMarkdown(store.all())
assert.match(rangeMd, /### L10-L12/, 'a range comment names both ends')
assert.match(rangeMd, /\+ const a = 1\n\+ const b = 2\n\+ const c = 3/, 'every line of the range is quoted')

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
assert.equal((await (await app.request('/api/comments')).json())[0].status, 'open')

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

assert.equal(clearState(realRepo).length, 1, 'clearing forgets exactly one repository')
assert.equal(listState().filter((r) => r.repoRoot === realRepo).length, 0, 'and it is gone afterwards')
assert.deepEqual(await (await createApp({ clientDir: repo, base: null }).request('/api/viewed')).json(), {}, 'a cleared review starts empty')

// --- quick open matches the way an editor's does: letters in order, not a substring ---
const { score } = await import('./src/ui/fuzzy.js')
assert.ok(score('sidebar/Comment.tsx', 'sbcm') >= 0, 'initials scattered through a path still match')
assert.equal(score('sidebar/Comment.tsx', 'xyz'), -1, 'letters that are not all there do not match')
assert.ok(score('App.tsx', 'app') < score('src/wrapper.tsx', 'app'), 'a hit at the start ranks first')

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

// --- commit listing ---
assert.equal(listCommits('HEAD~1')[0].subject, 'second-for-base')

process.chdir(tmpdir())
rmSync(repo, { recursive: true, force: true })
rmSync(stateHome, { recursive: true, force: true })
console.log('all checks passed')
