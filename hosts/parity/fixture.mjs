// Node only: materialises a scenario's fixture as a real git repo, for adapters that run a command hook (Copilot, Codex).
// The Claude runner uses runner.mjs's memoryRepo instead, since its test kit can't reach the file system or git.
import { execFileSync } from 'node:child_process'
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { makeTemp, removeTemp } from '../test-temp.mjs'
import { dirname, join } from 'node:path'

const git = (dir, ...args) => execFileSync('git', args, { cwd: dir, stdio: ['ignore', 'pipe', 'pipe'] }).toString()

/** Writes `files` ({path: text|null}, null = delete) into `dir`, folders made as needed. */
export const put = (dir, files) => {
  for (const [p, text] of Object.entries(files ?? {})) {
    const at = join(dir, p)
    if (text === null) rmSync(at, { force: true })
    else {
      mkdirSync(dirname(at), { recursive: true })
      writeFileSync(at, text)
    }
  }
}

/** A temp git repo holding `fixture.committed` as HEAD, `fixture.branches`, `fixture.staged` added to the index and `fixture.worktrees`: { dir, remove() }. */
export function makeRepo(fixture) {
  const dir = makeTemp('jbit-parity-')
  git(dir, 'init', '-q', '-b', 'main')
  git(dir, 'config', 'user.email', 'parity@example.invalid')
  git(dir, 'config', 'user.name', 'parity')
  git(dir, 'config', 'commit.gpgsign', 'false')
  put(dir, fixture.committed)
  git(dir, 'add', '-A')
  git(dir, 'commit', '-q', '-m', 'fixture')
  // a merged branch sits at HEAD, an unmerged one a commit past it
  for (const [name, how] of Object.entries(fixture.branches ?? {})) {
    const at = how === 'merged' ? 'HEAD' : git(dir, 'commit-tree', 'HEAD^{tree}', '-p', 'HEAD', '-m', name).trim()
    git(dir, 'branch', name, at)
  }
  put(dir, fixture.staged)
  if (Object.keys(fixture.staged ?? {}).length) git(dir, 'add', '-A')
  // after the staging, so `git add -A` never takes a worktree in as an embedded repo; each lives inside `dir`, removed with it
  for (const w of fixture.worktrees ?? []) git(dir, 'worktree', 'add', '-q', ...(w.branch ? ['-b', w.branch] : ['--detach']), w.path)
  return { dir, remove: () => removeTemp(dir) }
}
