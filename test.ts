/**
 * Smallest thing that fails if the review logic breaks: run a real review
 * against a throwaway git repo. `npm test`.
 */
import strict from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, mkdirSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

// the renderer reads the browser's user agent as it loads, and Node has no navigator before 21
;(globalThis as { navigator?: unknown }).navigator ??= { userAgent: 'node' }

// Every failed check is reported, not only the first: one broken section must
// not hide what else broke. A failure that leaves later code without the value
// it needs still stops the run, and what was collected is printed on the way out.
const failures: string[] = []
const assert: typeof strict = new Proxy(strict, {
  get(target, key) {
    const fn = Reflect.get(target, key)
    if (typeof fn !== 'function' || key === 'AssertionError') return fn
    return (...args: unknown[]) => {
      try {
        return fn(...args)
      } catch (e) {
        if (!(e instanceof strict.AssertionError)) throw e
        // the first test.ts frame is this wrapper; the second is the check that failed
        const at = [...(e.stack ?? '').matchAll(/test\.ts:(\d+)/g)][1]?.[1]
        failures.push(`test.ts:${at ?? '?'}  ${e.message.split('\n')[0]}`)
      }
    }
  },
})
process.on('exit', () => {
  if (!failures.length) return
  console.error(`${failures.length} check${failures.length > 1 ? 's' : ''} failed:\n${failures.map((f) => `  ${f}`).join('\n')}`)
  process.exitCode = 1
})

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
const patch = await rangeDiff(null)
assert.match(patch, /a\.ts/, 'changed file must appear in the diff')
assert.match(patch, /new\.txt/, 'untracked file must appear in the diff')
// An untracked file has no id in the object database, so its patch carries one
// we compute. It has to follow the content: anything keyed on the diff's object
// ids — viewed progress, the whole-file cache — cannot tell two versions of an
// untracked file apart if this is a constant.
const untrackedIndex = async () => /new\.txt\n.*\nindex \S+\.\.(\S+)/.exec(await rangeDiff(null))?.[1]
const firstId = await untrackedIndex()
assert.ok(firstId && !/^0+$/.test(firstId), 'an untracked file gets a real object id')
write('new.txt', 'hello again\n')
assert.notEqual(await untrackedIndex(), firstId, 'editing an untracked file changes that id')
write('new.txt', 'hello\n')
assert.equal(await untrackedIndex(), firstId, 'and the same content gives the same id back')
// an untracked app without its own .gitignore must not inline its dependencies or bundles
write('app/node_modules/dep/index.js', 'module.exports = 1\n')
write('app/bundle.js', 'x'.repeat(2 * 1024 * 1024))
const withApp = await rangeDiff(null)
assert.doesNotMatch(withApp, /node_modules/, 'untracked node_modules stay out of the diff')
assert.match(withApp, /Binary files \/dev\/null and b\/app\/bundle\.js differ/, 'a huge untracked file is listed, not inlined')
{
  write('app/image.bin', '\0'.repeat(2 * 1024 * 1024))
  const large = {}
  await rangeDiff(null, undefined, large)
  assert.deepEqual(large, { 'app/bundle.js': 2 * 1024 * 1024 }, 'and the page is told how much text it is not showing')
}
// --- every untracked file git status names is in the review, under its real name ---
{
  const { patchFiles } = await import('./src/ui/patchFiles.js')
  mkdirSync(join(repo, 'odd/folder'), { recursive: true })
  write('odd/quo"te\\n.txt', 'q\n')
  write('odd/empty.txt', '')
  symlinkSync('nowhere', join(repo, 'odd/dangling'))
  symlinkSync('folder', join(repo, 'odd/dirlink'))
  const odd = patchFiles(await rangeDiff(null)).filter((f) => f.name.startsWith('odd/'))
  assert.deepEqual(odd.map((f) => f.name), ['odd/dangling', 'odd/dirlink', 'odd/empty.txt', 'odd/quo"te\\n.txt'])
  assert.deepEqual(odd.map((f) => f.additionLines.join('')), ['nowhere', 'folder', '', 'q\n'], 'a link shows the path it points to')
  assert.equal(odd[0].mode, '120000')
  process.chdir(join(repo, 'odd'))
  assert.match(await rangeDiff(null), /b\/new\.txt/, 'started in a folder, it still sees the whole worktree')
  process.chdir(repo)

  // a file that became a link comes from git as a delete and an add
  rmSync(join(repo, 'a.ts'))
  symlinkSync('new.txt', join(repo, 'a.ts'))
  const swapped = patchFiles(await rangeDiff(null)).filter((f) => f.name === 'a.ts')
  assert.equal(swapped.length, 1, 'one path is one file of the review')
  assert.deepEqual([swapped[0].type, swapped[0].prevMode, swapped[0].mode, swapped[0].hunks.length], ['change', '100644', '120000', 1])
  assert.deepEqual([swapped[0].deletionLines, swapped[0].additionLines], [['export const one = 1\n'], ['new.txt']])
  rmSync(join(repo, 'a.ts'))
  write('a.ts', 'export const one = 2\n')
  rmSync(join(repo, 'odd'), { recursive: true })
}
rmSync(join(repo, 'app'), { recursive: true })

// --- review rounds: snapshot, then only later edits show up ---
const before = git('status', '--short')
const tree1 = await worktreeTree()
assert.equal(git('status', '--short'), before, 'snapshotting must not touch the real index')
write('later.txt', 'added after the round\n')
const since = await treeDiff(tree1)
assert.match(since, /later\.txt/, 'file added after the round must show')
assert.doesNotMatch(since, /a\.ts/, 'file already reviewed must not show again')
const tree2 = await worktreeTree()
assert.equal(await treeDiff(tree1, tree2), since, 'round-to-round diff must match round-to-worktree here')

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
assert.match(await rangeDiff(null), /big\.lock/, 'without an exclude the lockfile is reviewed')
assert.doesNotMatch(await rangeDiff(null, ['*.lock']), /big\.lock/, 'excluded paths must not reach the client')
assert.match(await rangeDiff(null, ['*.lock']), /a\.ts/, 'excluding one glob must not drop everything else')

// --- moved files read as renames, not as a delete plus an add ---
// Rename detection compares content, so the fixture needs enough of it to match on.
write('lib.ts', Array.from({ length: 20 }, (_, i) => `export const v${i} = ${i}`).join('\n') + '\n')
git('add', 'lib.ts')
git('commit', '-qm', 'lib')
mkdirSync(join(repo, 'moved'), { recursive: true })
git('mv', 'lib.ts', 'moved/lib.ts')
assert.match(await rangeDiff(null), /rename from lib\.ts/, 'a move must be reported as a rename, not a delete plus an add')
git('mv', 'moved/lib.ts', 'lib.ts')

// --- git failures carry git's own words, for a 400 rather than a bare 500 ---
await assert.rejects(() => rangeDiff('no-such-ref-at-all'), (e: unknown) => e instanceof GitError && /no-such-ref-at-all/.test((e as Error).message))
assert.ok((await listRefs()).length > 0, 'the base picker needs refs to offer')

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
// --- the whole project can be listed, for files a review needs but does not hold ---
{
  mkdirSync(join(repo, 'node_modules/dep'), { recursive: true })
  writeFileSync(join(repo, 'node_modules/dep/index.js'), 'x\n')
  writeFileSync(join(repo, 'ignored.log'), 'x\n')
  writeFileSync(join(repo, 'fresh é.txt'), 'x\n')
  const had = existsSync(join(repo, '.gitignore')) ? readFileSync(join(repo, '.gitignore'), 'utf8') : null
  writeFileSync(join(repo, '.gitignore'), `${had ?? ''}\nignored.log\n`)
  const list = (await (await app.request('/api/files')).json()) as string[]
  assert.ok(list.includes('a.ts'), 'a tracked file is listed whether or not it changed')
  assert.ok(list.includes('fresh é.txt'), 'and an untracked one, by its real name')
  assert.ok(!list.some((f) => f.startsWith('node_modules/') || f === 'ignored.log' || f.startsWith('.git/')), 'but nothing ignored, no dependencies and none of git itself')
  assert.equal(new Set(list).size, list.length, 'each once')
  rmSync(join(repo, 'node_modules'), { recursive: true })
  rmSync(join(repo, 'ignored.log'))
  rmSync(join(repo, 'fresh é.txt'))
  if (had === null) rmSync(join(repo, '.gitignore'))
  else writeFileSync(join(repo, '.gitignore'), had)
}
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
{
  const again = createApp({ clientDir: repo, base: null })
  const meta = async (a: typeof again) => (await a.request('/api/meta')).json()
  assert.deepEqual([(await meta(again)).base, (await meta(again)).lastBase], [null, 'HEAD~1'], 'a restart offers the base picked before, and does not apply it')
  await again.request('/api/base', { method: 'PUT', body: JSON.stringify({ base: null }) })
  assert.equal((await meta(again)).lastBase, null, 'picking the working tree forgets it')
}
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

// a tick is merged into what is stored: another tab's stay, and a file has one entry
const putViewed = (body: unknown) =>
  app.request('/api/viewed', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
await putViewed({ view: 'all', files: { 'b.ts': 'b.ts:1:2', 'c.ts': 'c.ts:1:2' } })
assert.deepEqual(await (await putViewed({ view: 'all', files: { 'b.ts': 'b.ts:1:3', 'c.ts': null } })).json(), { all: ['a.ts', 'b.ts:1:3'] })
assert.equal((await putViewed({ view: 'all', files: { 'b.ts': 1 } })).status, 400)
assert.equal((await putViewed({ view: 'all', files: [null] })).status, 400)

// preferences are kept by the server, since each run is a new origin to the browser
const putPrefs = (body: unknown) =>
  app.request('/api/prefs', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
assert.equal((await putPrefs({ diffStyle: 'unified' })).status, 200)
assert.equal((await putPrefs({ theme: 'dark' })).status, 200)
assert.deepEqual(await (await createApp({ clientDir: repo, base: null }).request('/api/prefs')).json(), { diffStyle: 'unified', theme: 'dark' }, 'preferences survive a restart, merged key by key')
assert.equal((await putPrefs(['split'])).status, 400, 'preferences must be an object')

// hunks ticked inside a file are kept per view and file, and an empty list forgets the file
const putHunks = (body: unknown) =>
  app.request('/api/viewed-hunks', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
assert.equal((await putHunks({ view: 'all', files: { 'a.ts': ['k1', 'k2'], 'b.ts': ['k3'] } })).status, 200)
assert.equal((await putHunks({ view: 'all', files: { 'b.ts': [] } })).status, 200)
assert.deepEqual(await (await createApp({ clientDir: repo, base: null }).request('/api/viewed-hunks')).json(), { all: { 'a.ts': ['k1', 'k2'] } }, 'ticked hunks survive a restart')
assert.equal((await putHunks({ view: 'all', files: { 'a.ts': 'k1' } })).status, 400, 'hunk keys must be a list')
assert.equal((await putHunks({ view: 'all', files: { 'a.ts': [] } })).status, 200)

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
  const { changeSpans, matchSpans, changeBlocks } = await import('./src/ui/rulerSpans.js')
  const patch = [
    'diff --git a/r.ts b/r.ts', '--- a/r.ts', '+++ b/r.ts',
    '@@ -10,4 +10,5 @@', ' keep', '-old one', '+new one', '+new two', ' keep', ' keep',
    '@@ -40,2 +41,2 @@', ' tail', '-gone', '+here', '',
  ].join('\n')
  const [file] = parsePatchFiles(patch)[0].files
  assert.deepEqual(changeSpans(file).map((s) => `${s.kind}:${s.from}-${s.to}`), ['del:11-11', 'add:11-12', 'del:41-41', 'add:42-42'], 'changed runs land on their own side\'s line numbers')
  assert.deepEqual(changeBlocks(file).map((b) => `${b.side}:${b.line}`), ['deletions:11', 'deletions:41'], 'n stops once a change, on its top row')
  const added = parsePatchFiles(patch.replace('-old one\n', '').replace('@@ -10,4 +10,5 @@', '@@ -10,3 +10,5 @@'))[0].files[0]
  assert.deepEqual(changeBlocks(file)[0].runs.map((r) => `${r.side}:${r.from}-${r.to}`), ['deletions:11-11', 'additions:11-12'], 'and knows how far the change runs, so a long one is paged through')
  assert.deepEqual(changeBlocks(added).map((b) => `${b.side}:${b.line}`), ['additions:11', 'deletions:41'], 'and on the first added line where nothing was removed')
  assert.deepEqual(changeBlocks(file, true).map((b) => `${b.side}:${b.line}`), ['additions:11', 'additions:42'], 'side by side, on the new line of that row, which c is about')
  assert.deepEqual(matchSpans(file, 'new').map((s) => `${s.side}:${s.from}`), ['additions:11', 'additions:12'], 'a partial diff maps matches through its hunks')

  // --- what c takes, and the lines the arrows walk ---
  const { commentPlace, lineStops, nextLine } = await import('./src/ui/pickLines.js')
  const blocks = changeBlocks(file)
  assert.deepEqual(commentPlace(blocks, { path: 'r.ts', side: 'deletions', line: 11 }), { side: 'additions', lineNumber: 12, startLine: 11 }, 'c on replaced code is about what replaced it')
  assert.deepEqual(commentPlace(blocks, { path: 'r.ts', side: 'deletions', line: 11, from: 11 }), { side: 'deletions', lineNumber: 11 }, 'unless the old line was picked')
  assert.deepEqual(commentPlace(blocks, { path: 'r.ts', side: 'additions', line: 13 }), { side: 'additions', lineNumber: 13 }, 'an unchanged line is one line')
  assert.deepEqual(commentPlace(blocks, { path: 'r.ts', side: 'additions', line: 11, from: 13 }), { side: 'additions', lineNumber: 13, startLine: 11 }, 'a range grown upwards')
  const long = [{ side: 'deletions' as const, line: 5, runs: [{ side: 'deletions' as const, from: 5, to: 8 }, { side: 'additions' as const, from: 5, to: 104 }] }]
  assert.deepEqual(commentPlace(long, { path: 'r.ts', side: 'additions', line: 70 }), { side: 'additions', lineNumber: 70 }, 'a very long change is one line of it')
  const walk = (stops: ReturnType<typeof lineStops>, at: { side: 'additions' | 'deletions'; line: number } | null, d: 1 | -1, grow = false, top: (b: { line: number }) => number | undefined = () => undefined) => {
    const seen: string[] = []
    while (at && seen.length < 20) if ((at = nextLine(stops, at, d, grow, top))) seen.push(`${at.side[0]}${at.line}`)
    return seen.join(' ')
  }
  const stops = lineStops(file)
  assert.equal(walk(stops, { side: 'additions', line: 10 }, 1), 'd11 a11 a12 a13 a14 a41 d41 a42', 'down through every line shown, old before new')
  assert.equal(walk(stops, { side: 'additions', line: 13 }, -1), 'a12 a11 d11 a10', 'and back up')
  assert.equal(walk(stops, { side: 'additions', line: 10 }, 1, true), 'a11 a12 a13 a14 a41 a42', 'a range keeps to its side')
  assert.equal(walk(stops, { side: 'deletions', line: 10 }, 1, true), 'd11 d12 d13 d40 d41', 'the old one too')
  // a whole file with lines 1-2, 9-15 folded: every line in a fold has the place of its bar
  const gaps = [...Array.from({ length: 16 }, (_, i) => ({ additions: i + 1, deletions: i + 1, ...(i < 4 || i > 6 ? { gap: true as const } : {}) }))]
  const place = (b: { line: number }) => (b.line <= 2 ? 0 : b.line >= 9 && b.line <= 15 ? 500 : b.line * 20)
  assert.equal(walk(gaps, { side: 'additions', line: 5 }, -1, false, place), 'a4 a3', 'a fold at the top ends the walk')
  assert.equal(walk(gaps, { side: 'additions', line: 7 }, 1, false, place), 'a8 a16', 'one between is stepped over, up to the line unfolded after it')
  assert.equal(walk(gaps, { side: 'additions', line: 16 }, -1, false, place).split(' ')[0], 'a8', 'both ways')

  // --- where ] starts, and which draft is whose ---
  const { walkComments } = await import('./src/ui/commentWalk.js')
  const { readKey } = await import('./src/ui/boxes.js')
  const said = [['1', 'a', 5], ['2', 'b', 3], ['3', 'b', 9], ['4', 'c', 1]].map(([id, filePath, lineNumber]) => ({ id, filePath, lineNumber }) as { id: string; filePath: string; lineNumber: number })
  const go = (d: 1 | -1, last: string | null, path: string, line = 0, open = said) => walkComments(said, open, d, last, { files: ['a', 'b', 'c', 'd'], path, line })?.id
  assert.deepEqual([go(1, null, 'b'), go(1, null, 'b', 5), go(1, null, 'b', 12), go(1, null, 'd', 7)], ['2', '3', '2', '1'], 'from the line being read, in this file first')
  assert.deepEqual([go(-1, null, 'b', 5), go(-1, null, 'd')], ['2', '4'])
  assert.deepEqual([go(1, '2', 'b', 9), go(-1, '2', 'b', 9)], ['3', '1'], 'from the current one while its file is on the page')
  assert.equal(go(1, '1', 'c'), '4', 'not from one left behind in another file')
  assert.equal(go(1, '2', 'b', 0, said.filter((c) => c.id !== '2')), '3', 'one just resolved still holds the place')
  const own = [{ id: 'x1', filePath: 'src/a.ts', commit: 'all' }]
  assert.deepEqual(['all:src/a.ts:additions:3-9', 'since:1..2:odd:name.ts:deletions:4-4+', 'since:src/a.ts:file', 'reply:x1', 'edit:gone'].map((k) => { const u = readKey(k, own); return u && `${u.view} ${u.path}` }),
    ['all src/a.ts', 'since:1..2 odd:name.ts', 'since src/a.ts', 'all src/a.ts', null])

  // --- a hunk is ticked viewed under its changed lines, so the tick outlives edits elsewhere ---
  const { hunkSpans, viewedHunks, hunkAt } = await import('./src/ui/viewed.js')
  const spans = hunkSpans(file)
  assert.deepEqual(spans.map((s) => `${s.anchor.side}:${s.anchor.line}`), ['additions:14', 'additions:42'], 'the tick sits under the last row of its hunk')
  assert.deepEqual(spans.map((s) => `${s.lastChange.side}:${s.lastChange.line}`), ['additions:12', 'additions:42'], 'and reading resumes after its last changed line')
  assert.equal(hunkAt(spans, 'deletions', 41)?.key, spans[1].key, 'a cursor line finds its hunk on its own side')
  assert.equal(hunkAt(spans, 'additions', 30), undefined, 'and none between hunks')
  // the same two changes, pushed down three lines by an edit above, with one changed line reworded
  const moved = parsePatchFiles(patch.replace('@@ -10,4 +10,5 @@', '@@ -13,4 +13,5 @@').replace('@@ -40,2 +41,2 @@', '@@ -43,2 +44,2 @@').replace('+here', '+there'))[0].files[0]
  const later = hunkSpans(moved)
  assert.equal(later[0].key, spans[0].key, 'a hunk that only moved keeps its key')
  assert.notEqual(later[1].key, spans[1].key, 'a hunk whose change was edited gets a new one')
  assert.deepEqual(viewedHunks(spans.map((s) => s.key), later, false), new Set([later[0].key]), 'so only the edited hunk asks to be read again')
  assert.equal(viewedHunks([], later, true).size, 2, 'a file ticked as a whole has every hunk viewed')
  const twice = hunkSpans(parsePatchFiles(patch.replace('@@ -40,2 +41,2 @@', '@@ -40,2 +41,3 @@').replace('-gone', '-old one').replace('+here', '+new one\n+new two'))[0].files[0])
  assert.notEqual(twice[0].key, twice[1].key, 'two hunks making the same change are told apart')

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

// --- a comment's Markdown is built as elements, so nothing in it is ever read as markup ---
{
  const { createElement } = await import('react')
  const { renderToStaticMarkup } = await import('react-dom/server')
  const { Markdown } = await import('./src/ui/components/Markdown.js')
  const md = (text: string) => renderToStaticMarkup(createElement(Markdown, { text })).replace(/^<div class="md ">|<\/div>$/g, '')
  assert.equal(md('use `a_b` **now**'), '<p>use <code>a_b</code> <strong>now</strong></p>', 'code spans and bold')
  assert.equal(md('snake_case_name stays'), '<p>snake_case_name stays</p>', 'underscores are names, not emphasis')
  assert.equal(md('- one\n- two\n\n1. first'), '<ul><li>one</li><li>two</li></ul><ol><li>first</li></ol>', 'lists, by kind')
  assert.equal(md('```ts\nconst a = `x`\n```\nafter'), '<pre><code>const a = `x`</code></pre><p>after</p>', 'a fenced block is kept verbatim')
  assert.equal(md('<img src=x onerror=alert(1)>'), '<p>&lt;img src=x onerror=alert(1)&gt;</p>', 'markup in a comment is text')
  assert.equal(md('[x](javascript:alert(1)) [y](https://a.b/c)'), '<p>[x](javascript:alert(1)) <a href="https://a.b/c" target="_blank" rel="noreferrer noopener">y</a></p>', 'only web links become links')
}

// --- quick open matches the way an editor's does: letters in order, not a substring ---
const { score } = await import('./src/ui/fuzzy.js')
assert.ok(score('sidebar/Comment.tsx', 'sbcm') >= 0, 'initials scattered through a path still match')
assert.equal(score('sidebar/Comment.tsx', 'xyz'), -1, 'letters that are not all there do not match')
assert.ok(score('App.tsx', 'app') < score('src/wrapper.tsx', 'app'), 'a hit at the start ranks first')
assert.ok(score('m/o/mod12/a.ts', 'mod12') < score('m/o/dx1/2.ts', 'mod12'), 'letters in one piece beat scattered ones')
{
  const { quickOpen, splitLine } = await import('./src/ui/fuzzy.js')
  assert.deepEqual(splitLine('src/ui/api.ts:40'), { q: 'src/ui/api.ts', line: 40 })
  assert.deepEqual(splitLine('api.ts:40:7'), { q: 'api.ts', line: 40 })
  assert.deepEqual(splitLine('api.ts:'), { q: 'api.ts', line: undefined }, 'half typed, it still names the file')
  assert.deepEqual(splitLine('api.ts'), { q: 'api.ts' })
  const review = ['src/ui/api.ts', 'src/types.ts']
  const top = (q: string, project: string[] = []) => quickOpen(review, project, q).flatMap((g) => g.paths)[0]
  for (const q of ['src/types.ts', 'types.ts', '/home/me/repo/src/types.ts', 'b/src/types.ts', 'types src']) assert.equal(top(q), 'src/types.ts', q)
  assert.equal(top('ui/api'), 'src/ui/api.ts', 'a folder and a name')
  assert.equal(top('api', ['api.ts']), 'src/ui/api.ts', 'a file under review comes first')
  assert.equal(top('sty', ['src/sty.css']), 'src/sty.css', 'unless only the project holds the text in one piece')
  const many = Array.from({ length: 60 }, (_, i) => `lib/api${i}.ts`)
  assert.deepEqual(quickOpen(review, many, 'api').map((g) => g.paths.length), [1, 40], 'each group has its own cap')
}

// --- viewed progress is per file version, the way GitLab unticks a changed file ---
const { splitViewed, upgradeViewed, carryViewed, fileKey, withCacheKey } = await import('./src/ui/viewed.js')
const asFile = (name: string, prev: string, next: string) =>
  ({ name, prevObjectId: prev, newObjectId: next }) as unknown as Parameters<typeof fileKey>[0]
const v1 = asFile('a.ts', 'aaa', 'bbb')
assert.notEqual(withCacheKey(asFile('a.ts', 'aaa', 'bbb')).cacheKey, withCacheKey(asFile('a.ts', 'aaa', 'ccc')).cacheKey, 'colours are kept per version')
assert.equal(withCacheKey(asFile('a.ts', '', '')).cacheKey, undefined, 'and not at all for a version that cannot be told apart')
const v2 = asFile('a.ts', 'aaa', 'ccc') // the same file, edited since
const other = asFile('b.ts', 'ddd', 'eee')

const { mergeViewed } = await import('./src/progress.js')
const ticked = mergeViewed([], { 'a.ts': fileKey(v1) })
assert.deepEqual(splitViewed(ticked, [v1, other]).viewed, new Set(['a.ts']), 'a file just ticked reads as viewed')
const after = splitViewed(ticked, [v2, other])
assert.deepEqual(after.viewed, new Set(), 'editing it takes the tick away')
assert.deepEqual(after.changed, new Set(['a.ts']), 'and says why, rather than looking never opened')
assert.deepEqual(splitViewed(ticked, [other]).changed, new Set(), 'a file this view does not show is neither')

const reticked = mergeViewed(ticked, { 'a.ts': fileKey(v2) })
assert.equal(reticked.filter((e) => e.startsWith('a.ts:')).length, 1, 'reading it again replaces the stale entry')
assert.deepEqual(splitViewed(reticked, [v2, other]).viewed, new Set(['a.ts']), 'and the new version reads as viewed')
assert.deepEqual(splitViewed(mergeViewed(reticked, { 'a.ts': null }), [v2, other]).changed, new Set(), 'unticking by hand is not a change to report')
assert.deepEqual(mergeViewed(reticked, { 'b.ts': fileKey(other) }), [...reticked, fileKey(other)], 'ticking one file leaves the others as they are stored')
// git add changes how long an untracked file's id is printed, not what it names
const long = asFile('c.ts', '0000000', '0123456789ab')
assert.deepEqual(splitViewed([fileKey(long)], [asFile('c.ts', '0000000', '0123456')]).viewed, new Set(['c.ts']), 'an id cut shorter is the same version')

// reading what changed since the version ticked in the whole range reads the file there too
const [at0, at1, at2] = ['1111111', '2222222', '3333333']
const range = [`a.ts:${at0}:${at1}`]
assert.equal(carryViewed(range, asFile('a.ts', at1, at2)), `a.ts:${at0}:${at2}`, 'the tick moves on with the file')
assert.equal(carryViewed(range, asFile('a.ts', '4444444', at2)), undefined, 'not when a version in between was never read')
assert.equal(carryViewed([], asFile('a.ts', at1, at2)), undefined, 'nor when the whole file never was')
const born = asFile('n.ts', '0000000', at1)
assert.equal(carryViewed([], born), fileKey(born), 'a file that starts here has nothing else to read')
{
  const { Unsaved } = await import('./src/ui/unsaved.js')
  const u = new Unsaved<string | null>()
  u.add('all', { 'a.ts': 'x' })
  const [first] = u.batches()
  u.add('all', { 'a.ts': null })
  first.saved()
  assert.deepEqual(u.batches()[0].files, { 'a.ts': null }, 'a save confirms what it sent, not what was written since')
  const [early, late] = [u.ask(), u.ask()]
  assert.ok(late() && !early(), 'an answer overtaken by a newer one is not read')
}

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
const mark = (label?: string) => app.request('/api/patchsets', { method: 'POST', body: JSON.stringify({ label }) })
const round = await (await mark('hand-over')).json()
const again = await mark()
assert.equal(again.status, 200, 'an unchanged tree makes no new round')
assert.deepEqual(await again.json(), { ...round, same: true }, 'the latest round comes back instead')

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
const { changedLines, diffStat, totalStat } = await import('./src/ui/diffStat.js')
const hunk = (add: number, del: number) => ({ additionLines: add, deletionLines: del, additionCount: add + 9, deletionCount: del + 9 })
const oneFile = { hunks: [hunk(3, 1), hunk(2, 0)] } as unknown as Parameters<typeof diffStat>[0]
assert.deepEqual(diffStat(oneFile), { add: 5, del: 1 }, 'context lines are not counted as changes')
assert.equal(changedLines({ hunks: Array.from({ length: 37 }, () => hunk(1, 1)) } as unknown as Parameters<typeof diffStat>[0]), 74, 'scattered one-line edits are not a large change')
assert.deepEqual(totalStat([oneFile, oneFile]), { add: 10, del: 2 }, 'and a total is the sum over the files')

// --- commit listing ---
assert.equal((await listCommits('HEAD~1'))[0].subject, 'second-for-base')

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

// --- a path with non-ASCII letters is a path, whatever core.quotePath says ---
{
  const { commitDiff, rangeEnds } = await import('./src/git.js')
  git('config', 'core.quotePath', 'true')
  write('café.txt', 'un\n')
  git('add', 'café.txt')
  git('commit', '-qm', 'accent')
  write('café.txt', 'deux\n')
  write('新文件.txt', 'new\n')
  const p = await rangeDiff(null)
  assert.match(p, /^\+\+\+ b\/café\.txt$/m, 'a tracked non-ASCII path is printed as it is on disk')
  assert.match(p, /^\+\+\+ b\/新文件\.txt$/m, 'and an untracked one is not dropped from the review')
  git('checkout', '--', 'café.txt')
  rmSync(join(repo, '新文件.txt'))

  // --- an untracked file too big to read line by line is listed without being read ---
  writeFileSync(join(repo, 'big.bin'), 'a'.repeat(1024 * 1024 + 1))
  assert.match(await rangeDiff(null), /Binary files \/dev\/null and b\/big\.bin differ/, 'an oversized untracked file is a binary entry')
  rmSync(join(repo, 'big.bin'))

  // --- an A..B base compares from where B left A, and a merge shows what it brought in ---
  const home = git('rev-parse', '--abbrev-ref', 'HEAD').trim()
  const fork = git('rev-parse', 'HEAD').trim()
  git('checkout', '-qb', 'side-m')
  write('side-only.txt', 's\n')
  git('add', 'side-only.txt')
  git('commit', '-qm', 'side work')
  git('checkout', '-q', home)
  write('main-only.txt', 'm\n')
  git('add', 'main-only.txt')
  git('commit', '-qm', 'main moved on')
  const ranged = await rangeDiff(`${home}..side-m`)
  assert.match(ranged, /side-only\.txt/, 'the range shows the work on B')
  assert.doesNotMatch(ranged, /main-only\.txt/, 'and not what landed on A since, read backwards')
  assert.equal((await rangeEnds(`${home}..side-m`)).from, fork, 'the old side is the merge base')
  git('merge', '-q', '--no-ff', '--no-edit', 'side-m')
  assert.match(await commitDiff(git('rev-parse', 'HEAD').trim()), /side-only\.txt/, 'a clean merge is not an empty diff')

  // --- git's own directory is not review material ---
  assert.equal(readWorktreeFile('.git/config'), null, '.git/config is not served')

  // --- a malformed write is refused, not stored ---
  const app = createApp({ clientDir: repo, base: null })
  const send = (method: string, url: string, body: string) => app.request(url, { method, headers: { 'Content-Type': 'application/json' }, body })
  assert.equal((await send('POST', '/api/comments', JSON.stringify({ filePath: 'a.ts', side: 'sideways', lineNumber: 1, body: 'x' }))).status, 400, 'an unknown side is refused')
  assert.equal((await send('POST', '/api/comments', JSON.stringify({ filePath: 'a.ts', side: 'additions', lineNumber: '1', body: 'x' }))).status, 400, 'a line number must be a number')
  assert.equal((await send('POST', '/api/comments', '{not json')).status, 400, 'a body that is not JSON is the caller\'s mistake')
  const made = await (await send('POST', '/api/comments', JSON.stringify({ filePath: 'a.ts', side: 'additions', lineNumber: 1, body: 'x' }))).json()
  assert.equal((await send('PATCH', `/api/comments/${made.id}`, JSON.stringify({ status: 'done' }))).status, 400, 'an unknown status is refused')
  const signed = await (await send('POST', '/api/comments', JSON.stringify({ filePath: 'a.ts', side: 'additions', lineNumber: 1, body: 'x', author: `  ${'n'.repeat(80)}  ` }))).json()
  assert.equal(signed.author, 'n'.repeat(60), 'an author is kept, trimmed and bounded')
  const blank = await (await send('POST', '/api/comments', JSON.stringify({ filePath: 'a.ts', side: 'additions', lineNumber: 1, body: 'x', author: '   ' }))).json()
  assert.equal('author' in blank, false, 'a blank author is left unset')
  assert.equal((await send('PATCH', `/api/comments/${made.id}`, JSON.stringify({ status: 'resolved' }))).status, 200, 'a known one is taken')

  // --- two servers on one repository do not overwrite each other's comments ---
  const shared = join(repo, 'shared-comments.json')
  const one = new CommentStore(shared, 'b')
  const two = new CommentStore(shared, 'b')
  one.add({ ...draft, id: 's1' })
  two.add({ ...draft, id: 's2' })
  assert.deepEqual(one.all().map((c) => c.id), ['s1', 's2'], 'a comment written by the other process is kept')
  rmSync(shared)

  // --- both versions of a file are checked against the diff the page was served ---
  write('a.ts', `export const one = ${Date.now()}\n`)
  const served = (await (await app.request('/api/diff')).json()).patch as string
  const ids = /diff --git a\/a\.ts b\/a\.ts\nindex ([0-9a-f]+)\.\.([0-9a-f]+)/.exec(served)!
  assert.equal((await app.request(`/api/file-versions?path=a.ts&oldOid=${ids[1]}&newOid=${ids[2]}`)).status, 200, 'a file of the served diff has its versions')
  assert.equal((await app.request(`/api/file-versions?path=a.ts&oldOid=${ids[1]}&newOid=${ids[1]}`)).status, 404, 'ids that are not in it do not')
  const batch = await (await send('POST', '/api/file-versions', JSON.stringify({
    files: [
      { path: 'a.ts', oldOid: ids[1], newOid: ids[2] },
      { path: 'a.ts', oldOid: ids[1], newOid: ids[1] },
      { path: '../escape', oldOid: ids[1], newOid: ids[2] },
    ],
  }))).json()
  assert.equal(batch.files[0].new, readWorktreeFile('a.ts'), 'a batch reads each file of the served diff, a worktree side from disk')
  assert.equal(typeof batch.files[0].old, 'string', 'and its old side from git')
  assert.deepEqual(batch.files.slice(1), [null, null], 'and answers null for what the diff does not hold')
  assert.equal((await send('POST', '/api/file-versions', '{"files": "nope"}')).status, 400, 'a malformed batch is refused')

  // --- TypeScript answers from its own thread, and the server answers meanwhile ---
  write('tsconfig.json', '{ "include": ["*.ts"] }')
  const tsApp = createApp({ clientDir: repo, base: null })
  const hovering = tsApp.request('/api/lang/hover?path=a.ts&line=1&col=13')
  assert.equal((await tsApp.request('/api/comments')).status, 200, 'other requests are answered while the program builds')
  const hovered = await (await hovering).json()
  assert.match(hovered?.text ?? '', /const one/, 'a hover is answered by the TypeScript worker')

  // --- a poll that changed nothing is answered without a body ---
  const first = await app.request('/api/diff')
  const tag = first.headers.get('ETag')!
  assert.ok(tag, 'the diff carries a version tag')
  assert.equal((await app.request('/api/diff', { headers: { 'If-None-Match': tag } })).status, 304, 'the same diff asked again with its tag is a 304')
  assert.equal((await app.request('/api/diff', { headers: { 'If-None-Match': `W/${tag}` } })).status, 304, 'and so is the tag as compression weakened it')
  write('a.ts', `export const one = ${Date.now() + 1}\n`)
  assert.equal((await app.request('/api/diff', { headers: { 'If-None-Match': tag } })).status, 200, 'a changed diff is sent in full')

  // --- a language server that died is started again by the next request ---
  const fake = join(stateHome, 'fake-lsp.cjs')
  writeFileSync(fake, `
    let buf = Buffer.alloc(0), asked
    const send = (m) => { const b = JSON.stringify({ jsonrpc: '2.0', ...m }); process.stdout.write('Content-Length: ' + Buffer.byteLength(b) + '\\r\\n\\r\\n' + b) }
    process.stdin.on('data', (d) => {
      buf = Buffer.concat([buf, d])
      for (;;) {
        const i = buf.indexOf('\\r\\n\\r\\n')
        if (i < 0) return
        const n = Number(/Content-Length: (\\d+)/.exec(buf.subarray(0, i).toString())[1])
        if (buf.length < i + 4 + n) return
        const m = JSON.parse(buf.subarray(i + 4, i + 4 + n).toString())
        buf = buf.subarray(i + 4 + n)
        if (m.method === 'initialize') send({ id: m.id, result: { capabilities: {} } })
        // it asks for its settings, gives one answer with them in it, then crashes
        if (m.method === 'textDocument/hover') { asked = m.id; send({ id: 'cfg', method: 'workspace/configuration', params: { items: [{ section: 'toy.deep' }, { section: 'toy.deep.none' }] } }) }
        if (m.id === 'cfg') { send({ id: asked, result: { contents: 'pid ' + process.pid + ' ' + JSON.stringify(m.result) } }); setTimeout(() => process.exit(1), 20) }
      }
    })
  `)
  const lspConfig = join(stateHome, 'lods-lsp.json')
  writeFileSync(lspConfig, JSON.stringify({ languages: { fake: { command: [process.execPath, fake], extensions: ['.fake'], settings: { toy: { deep: 'yes' } } } } }))
  write('x.fake', 'hello\n')
  const withLsp = createApp({ clientDir: repo, base: null, config: lspConfig })
  const hover = async () => {
    const r = await withLsp.request('/api/lang/hover?path=x.fake&line=1&col=0')
    return { status: r.status, text: ((await r.json()) as { text?: string }).text }
  }
  const before = await hover()
  assert.equal(before.status, 200, 'the server answers while it is alive')
  assert.match(before.text!, /\["yes",null\]/, 'and is given the settings it asks for by name')
  await new Promise((r) => setTimeout(r, 300))
  const after = await hover()
  assert.equal(after.status, 200, 'and a request after it crashed gets a new one')
  assert.notEqual(after.text, before.text, 'which is a different process')
  rmSync(join(repo, 'x.fake'))
}

// --- ask Claude: a stand-in for the CLI records what it was given and answers like it ---
{
  const fake = join(stateHome, 'fake-claude.mjs')
  const seen = join(stateHome, 'asked.json')
  const session = '11111111-2222-3333-4444-555555555555'
  writeFileSync(fake, `#!${process.execPath}
import { readFileSync, writeFileSync } from 'node:fs'
const input = readFileSync(0, 'utf-8')
writeFileSync(${JSON.stringify(seen)}, JSON.stringify({ args: process.argv.slice(2), input, cwd: process.cwd() }))
const say = (o) => console.log(JSON.stringify(o))
if (input.includes('"initialize"')) {
  say({ type: 'control_response', response: { subtype: 'success', response: { models: [
    { value: 'default', resolvedModel: 'm-2', displayName: 'Default (recommended)', description: 'd' },
    { value: 'big', resolvedModel: 'm-2', displayName: 'Big 2', description: 'd' },
    { value: 'm-1', resolvedModel: 'm-1', displayName: 'Big 1', description: 'd', overflow: true },
  ] } } })
  process.exit(0)
}
say({ type: 'system', subtype: 'init', session_id: '${session}' })
if (input.includes('fail please')) say({ type: 'result', is_error: true, result: 'Not logged in' })
else {
  say({ type: 'assistant', message: { content: [{ type: 'tool_use', name: 'Read', input: { file_path: '/r/a.ts' } }] } })
  say({ type: 'stream_event', event: { type: 'content_block_delta', delta: { type: 'text_delta', text: 'because' } } })
  say({ type: 'result', is_error: false, result: 'because' })
}
`, { mode: 0o755 })
  process.env.LODS_CLAUDE = fake
  write('asked.txt', 'a new line to ask about\n')
  const app = createApp({ clientDir: repo, base: null })
  const post = (body: unknown, on = app) => on.request('/api/ask', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  const events = async (body: unknown) =>
    (await (await post(body)).text()).split('\n').filter((l) => l.startsWith('data: ')).map((l) => JSON.parse(l.slice(6)) as { type: string; message?: string })
  const given = () => JSON.parse(readFileSync(seen, 'utf-8')) as { args: string[]; input: string; cwd: string }

  const first = await events({ question: 'why?', context: { path: 'asked.txt', side: 'additions', line: 1, code: 'a new line' } })
  assert.deepEqual(first.map((e) => e.type), ['session', 'tool', 'text', 'done'], 'an answer streams as steps and ends once')
  assert.ok(given().input.includes('+a new line to ask about') && given().input.includes('looking at asked.txt:1') && given().input.trimEnd().endsWith('why?'), 'the diff, the place and the question are sent')
  assert.ok(given().args.includes('--restricted') && given().args[given().args.indexOf('--tools') + 1] === 'Read,Grep,Glob', 'it can only read')
  assert.equal(given().cwd, realpathSync(repo), 'and only in the repository under review')

  await events({ question: 'and then?', session })
  assert.ok(!given().input.includes('<diff>') && given().args.includes(session), 'a follow-up resumes without repeating the diff')
  write('asked.txt', 'it changed\n')
  await events({ question: 'now?', session })
  assert.ok(given().input.includes('+it changed'), 'a diff that changed is sent again')

  const models = async (on = app) => (await (await on.request('/api/ask/models')).json()) as { value: string; name: string; older: boolean }[]
  assert.deepEqual((await models()).map((m) => [m.value, m.name, m.older]), [['default', 'Default (Big 2)', false], ['big', 'Big 2', false], ['m-1', 'Big 1', true]], 'the models come from the CLI, and the default says which it is')
  await events({ question: 'x', model: 'm-1' })
  assert.equal(given().args[given().args.indexOf('--model') + 1], 'm-1', 'the chosen model is used')
  assert.equal((await post({ question: 'x', model: '--dangerously-skip-permissions' })).status, 400, 'a model is a name, never a flag')

  assert.deepEqual((await events({ question: 'fail please' })).at(-1), { type: 'error', message: 'Not logged in' }, 'a failure says why')
  process.env.LODS_CLAUDE = join(stateHome, 'no-such-claude')
  assert.ok((await events({ question: 'hello' })).at(-1)?.message?.includes('not on PATH'), 'a missing CLI is explained')
  assert.deepEqual(await models(), [], 'and offers no models')

  const agents = async (on = app) => ((await (await on.request('/api/ask/agents')).json()) as { id: string }[]).map((a) => a.id)
  process.env.LODS_CODEX = join(stateHome, 'no-such-codex')
  process.env.LODS_AGY = fake
  assert.deepEqual(await agents(), ['agy'], 'only the agents this machine has are offered')
  delete process.env.LODS_CODEX
  delete process.env.LODS_AGY
  assert.equal((await post({ question: 'x', agent: 'toString' })).status, 400, 'an unknown agent is refused')
  assert.equal((await app.request('/api/ask/models?agent=nobody')).status, 400, 'and has no models')

  assert.equal((await post({ question: ' ' })).status, 400, 'an empty question is refused')
  assert.equal((await post({ question: 'x', session: '--dangerously-skip-permissions' })).status, 400, 'a session is an id, never a flag')
  assert.equal((await post({ question: 'x', context: { path: '../../etc/passwd' } })).status, 400, 'context stays in the repository')
  const exposed = createApp({ clientDir: repo, base: null, host: '0.0.0.0' })
  assert.equal((await post({ question: 'x' }, exposed)).status, 403, 'and it is off when others can reach the server')
  assert.deepEqual(await agents(exposed), [], 'with no agent to pick')
  delete process.env.LODS_CLAUDE
  rmSync(join(repo, 'asked.txt'))
}

// --- which Python a project uses, asked in the order a developer would expect ---
{
  const { findPython, loadConfig } = await import('./src/config.js')
  const home = mkdtempSync(join(tmpdir(), 'lods-py-'))
  const env = (dir: string) => (mkdirSync(join(dir, 'bin'), { recursive: true }), writeFileSync(join(dir, 'bin/python'), ''), dir)
  const kept = { VIRTUAL_ENV: process.env.VIRTUAL_ENV, CONDA_PREFIX: process.env.CONDA_PREFIX, PATH: process.env.PATH }
  delete process.env.VIRTUAL_ENV
  delete process.env.CONDA_PREFIX
  assert.deepEqual(findPython(home, undefined), {}, 'none is a fair answer')
  env(join(home, 'venv'))
  assert.equal(findPython(home, undefined).venv, join(home, 'venv'), 'a virtualenv in the project is found by its usual name')
  process.env.CONDA_PREFIX = env(join(home, 'conda'))
  assert.equal(findPython(home, undefined).interpreter, join(home, 'conda/bin/python'), 'the one activated in the shell comes first')
  assert.equal(findPython(home, { venv: 'mine' }).interpreter, join(home, 'mine/bin/python'), 'and the config before that')
  assert.deepEqual(findPython(home, { interpreter: '/opt/python3' }), { interpreter: '/opt/python3' }, 'an absolute path is taken as it is')

  // with pyright on PATH, a repository with Python in it needs no config; without, the answer names the fix
  write('tool.py', 'x = 1\n')
  git('add', 'tool.py')
  const tools = join(home, 'tools')
  mkdirSync(tools)
  process.env.PATH = `${tools}:/usr/bin:/bin`
  assert.equal(loadConfig(repo).languages?.python, undefined, 'no pyright, no Python server')
  const bare = createApp({ clientDir: repo, base: null })
  const lookup = async (path: string) => (await bare.request(`/api/lang/definition?path=${path}&line=1&col=0`)).json()
  assert.match((await lookup('tool.py')).error, /needs pyright, which is not on PATH/, 'a Python file says what to install')
  assert.match((await lookup('tool.zig')).error, /No language server for \.zig files/, 'any other says where to name one')
  writeFileSync(join(tools, 'pyright-langserver'), '#!/bin/sh\n', { mode: 0o755 })
  const python = loadConfig(repo).languages?.python
  assert.deepEqual(python?.command, ['pyright-langserver', '--stdio'], 'pyright is wired up by itself')
  assert.equal((python?.settings as { python: { pythonPath: string } }).python.pythonPath, join(home, 'conda/bin/python'), 'against the environment found')
  const metaOf = async () => (await (await createApp({ clientDir: repo, base: null }).request('/api/meta')).json()).environments
  assert.ok((await metaOf()).some((e: { detail: string }) => e.detail === join(home, 'conda/bin/python')), 'and the page can say which one')
  git('rm', '-qf', '--cached', 'tool.py')
  rmSync(join(repo, 'tool.py'))
  rmSync(home, { recursive: true })
  for (const [k, v] of Object.entries(kept)) if (v === undefined) delete process.env[k]
  else process.env[k] = v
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

// --- a line of the diff, found again in the working tree ---
const { lineNow, around } = await import('./src/ui/lineNow.js')
const { searchText } = await import('./src/ui/find.js')
const then = ['a()', 'x()', 'b()', 'x()', 'c()']
const nowLines = ['new()\r\n', 'a()\r\n', 'x()\r\n', 'b()\r\n', 'x()\r\n', 'c()']
assert.equal(lineNow(then, 2, around(then, 2)), 2, 'an unchanged file keeps its numbers')
assert.equal(lineNow(nowLines, 2, around(then, 2)), 3, 'a line pushed down is followed')
assert.equal(lineNow(nowLines, 4, around(then, 4)), 5, 'of identical lines, the one between the same neighbours')
assert.equal(lineNow(nowLines, 1, around(['gone()'], 1)), null, 'a line that is no longer there is not guessed')
assert.deepEqual(searchText('Ab ab\nab', 'ab', false).map((h) => [h.line, h.nth]), [[1, 0], [1, 1], [2, 0]], 'finds every match in plain text')
assert.equal(searchText('Ab ab\nab', 'ab', true).length, 2, 'and minds the case when asked')

// --- panels: the page keeps 480px whatever is open, and the panel asked for last is on screen ---
{
  // the line being read, found again in another version of its file
  const { moved } = await import('./src/ui/place.js')
  const { patchFiles } = await import('./src/ui/patchFiles.js')
  const file = (id: string, lines: string[]) => patchFiles(`diff --git a/m.ts b/m.ts\nnew file mode 100644\nindex 0000000..${id}\n--- /dev/null\n+++ b/m.ts\n@@ -0,0 +1,${lines.length} @@\n${lines.map((l) => `+${l}\n`).join('')}`)[0]
  const old = Array.from({ length: 30 }, (_, i) => (i % 5 === 4 ? '}' : `const v${i} = ${i}`))
  const was = file('1111111', old)
  const at = (line: number) => ({ side: 'additions' as const, line })
  const to = (lines: string[], line: number) => moved(was, file('2222222', lines), at(line)).line
  assert.equal(to(['// a', '// b', ...old], 12), 14, 'lines added above push it down')
  assert.equal(to([...old, '// end'], 12), 12, 'lines added below leave it')
  assert.equal(to(['// a', ...old.slice(0, 11), 'rewritten', ...old.slice(12)], 12), 13, 'a rewritten line is found by its neighbours')
  assert.equal(to(['// a', ...old], 15), 16, 'a closing brace is not taken for another one')
  assert.equal(to(['x'], 12), 1, 'never past the end')
  const hunks = patchFiles('diff --git a/m.ts b/m.ts\nindex 1111111..3333333 100644\n--- a/m.ts\n+++ b/m.ts\n@@ -1,3 +1,3 @@\n a\n-b\n+c\n d\n@@ -40,3 +40,3 @@\n e\n-f\n+g\n h\n')[0]
  assert.deepEqual([moved(undefined, hunks, at(10)).line, moved(undefined, hunks, at(41)).line], [3, 41], 'a line folded away goes to the nearest one shown')
}

const { bring, fitPanels } = await import('./src/ui/panels.js')
const want = { ref: 576, ask: 380 }
assert.deepEqual(fitPanels(1920, bring(bring(['side'], 'ask'), 'ref'), want), { side: 301, ref: 576, ask: 380, page: 663 }, 'room for all: each at its own width')
const tight = fitPanels(1440, ['ref', 'side', 'ask'], want)
assert.ok(tight.side && tight.ref >= 320 && tight.ask >= 300 && tight.page >= 480 && tight.page < 483, 'all three fit at 1440, squeezed')
assert.deepEqual(fitPanels(1280, ['ref', 'side', 'ask'], want), { side: 301, ref: 499, ask: 0, page: 480 }, 'Ask gives way to Reference before the side bar does')
assert.deepEqual(fitPanels(900, ['ask', 'side', 'ref'], want), { side: 0, ref: 0, ask: 380, page: 520 }, 'then the side bar steps aside')
assert.deepEqual(fitPanels(900, bring(['ask', 'side', 'ref'], 'side'), want), { side: 301, ref: 0, ask: 0, page: 599 }, 'until it is asked for')
assert.deepEqual(fitPanels(720, ['ask', 'side'], want), { side: 0, ref: 0, ask: 300, page: 420 }, 'the one asked for shows in any window')

// --- copy for an AI agent: unresolved comments, located and quoted ---
const { agentPrompt } = await import('./src/ui/agentPrompt.js')
const base = { review: 'b', commit: 'all', side: 'additions' as const, createdAt: 0, replies: [] }
const prompt = agentPrompt([
  { ...base, id: '1', filePath: 'b.ts', lineNumber: 9, startLine: 7, lineContent: 'x()', body: 'rename x', status: 'open' },
  { ...base, id: '2', filePath: 'a.ts', lineNumber: 0, lineContent: '', body: 'split this file', status: 'draft', replies: [{ id: 'r', author: 'bob', body: 'ok', createdAt: 0 }] },
], 'feat')
assert.ok(prompt.indexOf('## 1. a.ts\n') < prompt.indexOf('## 2. b.ts:7-9'), 'sorted by file, range and whole-file locations')
assert.ok(prompt.includes('```\nx()\n```') && prompt.includes('> reply from bob: ok'), 'quotes the code and the replies')
assert.ok(prompt.startsWith('Review comments on branch `feat`') && agentPrompt([{ ...base, id: '3', filePath: 'a.ts', lineNumber: 3, lineContent: 'y', body: 'one', status: 'resolved' }]).startsWith('Review comments. '), 'branch named only when known')
assert.equal(agentPrompt([], 'feat'), '', 'nothing to copy is empty')
const closing = agentPrompt([
  { ...base, id: 'id-open', commit: 'abcdef0123'.repeat(4), filePath: 'a.ts', lineNumber: 3, lineContent: 'y', body: 'one', status: 'open' },
  { ...base, id: 'id-draft', filePath: 'b.ts', lineNumber: 3, lineContent: 'y', body: 'two', status: 'draft' },
], 'feat', '', 'http://localhost:4747')
assert.ok(closing.includes('## 1. a.ts:3 on commit abcdef0 (comment id-open)') && closing.includes('http://localhost:4747/api/comments/<id>/replies'), 'the agent can answer and resolve, and knows the commit')
assert.ok(!closing.includes('id-draft') && !prompt.includes('curl'), 'a draft is not the agent\'s to close, and no server means no steps')
assert.ok(!agentPrompt([], 'feat', 'look again', 'http://localhost:4747').includes('curl'), 'a summary alone has nothing to resolve')

// --- commit by commit: on to the newer one, then back to any passed over ---
const { nextCommit } = await import('./src/ui/nextCommit.js')
const four = ['d', 'c', 'b', 'a'].map((sha) => ({ sha, short: sha, author: '', date: 0, subject: '' }))
assert.equal(nextCommit(four, 'b', new Set(['b']))?.sha, 'c', 'the next newer one comes next')
assert.equal(nextCommit(four, 'b', new Set(['b', 'c']))?.sha, 'd', 'one already read is passed over')
assert.equal(nextCommit(four, 'd', new Set(['d']))?.sha, 'a', 'from the newest, the oldest not read')
assert.equal(nextCommit(four, 'a', new Set(['b', 'c', 'd'])), null, 'none left')
assert.equal(nextCommit(four, 'all', new Set()), null, 'a view that is not one commit leads to none')

// --- where a comment sits once the file has moved under it ---
const { locate, matches, shownIn, quote } = await import('./src/ui/anchor.js')
const { hydratePartialDiff, parsePatchFiles: parseOne } = await import('@pierre/diffs')
{
  type C = import('./src/types.js').Comment
  const text = ['import a', '', 'function one() {', '  if (!x) return null', '  go(x)', '}', '', 'function two() {', '  if (!y) return null', '  return x', '}', 'const total = 1']
  const on = (from: number, to = from, bare = false): C => ({
    ...base, id: 'c', filePath: 'a.ts', body: 'b', status: 'open', lineNumber: to, ...(to > from ? { startLine: from } : {}),
    lineContent: text.slice(from - 1, to).join('\n'),
    ...(bare ? {} : { context: { before: text.slice(Math.max(0, from - 4), from - 1), after: text.slice(to, to + 3) } }),
  })
  const at = (c: C, now: string[], whole = true) => {
    const p = locate(c, [undefined, ...now], whole)
    return `${p.startLine ? `${p.startLine}-` : ''}${p.lineNumber}${p.outdated ? ' outdated' : ''}`
  }
  const down = ['x', 'y', 'z', ...text]
  const c4 = on(4)
  assert.equal(locate(c4, [undefined, ...text], true), c4, 'a comment that did not move is the same object')
  assert.equal(at(on(4), down), '7', 'it follows its line down')
  assert.equal(at(on(3, 5), down), '6-8', 'and so does a range')
  assert.equal(at(on(11), down), '14', 'a closing brace is told from another by the lines around it')
  assert.equal(at(on(6), [...text.slice(0, 6), '}', ...text.slice(6)]), '6', 'a second brace beside it does not take it')
  assert.equal(at(on(4), text.map((l) => '  ' + l)), '4', 'indenting the code is not rewriting it')
  assert.equal(at(on(12, 12, true), down), '15', 'one stored without its surroundings follows a line that is there once')
  assert.equal(at(on(6, 6, true), down), '6 outdated', 'and is not guessed onto one of two')
  assert.equal(at(on(4), [...down.slice(0, 6), '  if (x == null) throw 1', ...down.slice(7)]), '7 outdated', 'rewritten: it stays where the code was, and says so')
  assert.equal(at(on(4, 5), [...down.slice(0, 6), 'a', 'b', 'c', ...down.slice(8)]), '7-9 outdated', 'a rewritten range covers what took its place')
  assert.equal(at(on(6), [...text.slice(0, 2), ...text.slice(6)]), '2 outdated', 'a deleted brace does not jump onto another function')
  assert.equal(at({ ...on(4), lineContent: '', context: undefined }, down), '4', 'with no code to look for the line is all there is')
  assert.equal(at({ ...on(4), lineContent: 'one\ntwo' }, down), '4', 'nor when the code given is not those lines')
  assert.equal(at(on(9, 11), ['new', 'file']), '2 outdated', 'in a file cut short it sits on the last line there is')
  assert.equal(at(on(9, 11), []), '0 outdated', 'and over the page when no line is left')
  assert.equal(at(on(12), [...text.slice(0, 3)], false), '12', 'a hunk-only file that does not hold the line says nothing about it')
  assert.equal(at({ ...on(4), lineNumber: 0, lineContent: '' }, []), '0', 'a comment on the file stays on the file')

  const old = Array.from({ length: 30 }, (_, i) => `line ${i + 1}`)
  const now = old.map((l, i) => (i === 14 ? 'changed' : l))
  const patch = ['diff --git a/a.ts b/a.ts', 'index 1111111..2222222 100644', '--- a/a.ts', '+++ b/a.ts', '@@ -14,3 +14,3 @@', ' line 14', '-line 15', '+changed', ' line 16', ''].join('\n')
  const part = parseOne(patch)[0].files[0]
  assert.deepEqual(quote(part, 'additions', 15, 15), { lineContent: 'changed', context: { before: ['line 14'], after: ['line 16'] } }, 'a hunk quotes what it holds')
  const full = hydratePartialDiff('merge', part, { oldFile: { name: 'a.ts', contents: old.join('\n') + '\n' }, newFile: { name: 'a.ts', contents: now.join('\n') + '\n' } })
  const [was, is] = [old.join('\n') + '\n', now.join('\n') + '\n']
  assert.ok(matches(part, { old: was, new: is }) && matches(part, { old: was, new: is.replace(/\n/g, '\r\n') }), 'the versions a patch was made from')
  assert.ok(matches(part, { old: was, new: is.slice(0, -1) }) && !matches(part, { old: was, new: is + 'one more\n' }), 'the last newline is not a line, and a line added after the patch was made is')
  assert.ok(!matches(part, { old: was, new: 'x\n' + is }) && !matches(part, { old: was, new: is.replace('line 14', 'line x') }), 'and not a file edited again since')
  assert.deepEqual(quote(full, 'deletions', 15, 15), { lineContent: 'line 15', context: { before: ['line 12', 'line 13', 'line 14'], after: ['line 16', 'line 17', 'line 18'] } }, 'a whole file quotes three lines each side')

  assert.ok(shownIn(on(4), 'since:2') && shownIn({ ...on(4), commit: 'since:2' }, 'all'), 'a round and the whole change show the same new side')
  assert.ok(!shownIn({ ...on(4), side: 'deletions' }, 'since:2') && !shownIn(on(4), 'since:1..2') && !shownIn(on(4), 'abc123'), 'an old side, two rounds compared and a commit are other code')
  assert.ok(agentPrompt([{ ...on(4), outdated: true }]).includes('a.ts:4 (this code has changed since the comment)'), 'the prompt says so too')

  // --- what an agent did since the page last looked ---
  const { news, waitsForYou } = await import('./src/ui/replies.js')
  const by = (author: string) => ({ ...on(4), replies: [{ id: author, author, body: 'r', createdAt: 0 }] })
  assert.equal(news([], [by('agent')]), null, 'the first load is not news')
  assert.equal(news([on(4)], [by('you')]), null, 'nor is your own reply')
  assert.equal(news([on(4)], [by('agent')]), 'agent replied on 1 comment')
  assert.equal(news([on(4)], [{ ...by('agent'), status: 'resolved' }]), 'agent replied on 1 comment and 1 is now resolved')
  assert.equal(news([on(4)], [{ ...on(4), status: 'resolved' }]), '1 comment resolved')
  assert.ok(waitsForYou(by('agent')) && !waitsForYou(by('You')) && !waitsForYou({ ...by('agent'), status: 'resolved' }), 'an open thread waits on you once someone else spoke last')
}

rmSync(repo, { recursive: true, force: true })
rmSync(stateHome, { recursive: true, force: true })
if (!failures.length) console.log('all checks passed')
