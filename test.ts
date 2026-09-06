/**
 * Smallest thing that fails if the review logic breaks: run a real review
 * against a throwaway git repo. `npm test`.
 */
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const repo = mkdtempSync(join(tmpdir(), 'review-lods-test-'))
const git = (...args: string[]) => execFileSync('git', args, { cwd: repo, encoding: 'utf-8', stdio: 'pipe' })
const write = (rel: string, text: string) => {
  mkdirSync(join(repo, rel, '..'), { recursive: true })
  writeFileSync(join(repo, rel), text)
}

process.chdir(repo)
git('init', '-q')
git('config', 'user.email', 't@x')
git('config', 'user.name', 't')
write('a.ts', 'export const one = 1\n')
git('add', '-A')
git('commit', '-qm', 'first')

const { rangeDiff, treeDiff, worktreeTree, readWorktreeFile, listCommits } = await import('./src/git.js')
const { CommentStore, PatchsetStore, toMarkdown } = await import('./src/store.js')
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
assert.equal((await (await app.request('/api/comments')).json())[0].status, 'open')

// --- path safety: the reference panel must not read outside the repo ---
assert.equal(readWorktreeFile('../../etc/passwd'), null, 'must refuse to escape the repo')
assert.equal(readWorktreeFile('/etc/passwd'), null, 'must refuse absolute paths outside the repo')
assert.equal(readWorktreeFile('a.ts'), 'export const one = 2\n')

// --- commit listing ---
git('commit', '-qam', 'second')
assert.equal(listCommits('HEAD~1')[0].subject, 'second')

process.chdir(tmpdir())
rmSync(repo, { recursive: true, force: true })
console.log('all checks passed')
