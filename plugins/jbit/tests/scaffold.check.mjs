// Checks on the eval scaffolds' guard: `node --test plugins/jbit/tests/scaffold.check.mjs`.
// Every evals/*/scaffold.sh (and the fixtures they are generated from) sources evals/fixtures/guard.sh and
// calls jbit_scaffold_guard before its first write, so run by hand in a non-empty folder or inside a git work
// tree it refuses with one line on stderr and writes nothing. These run the real scripts on temp folders.
import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

const plugin = join(dirname(fileURLToPath(import.meta.url)), '..')
const evals = join(plugin, 'evals')
const GUARD = join(evals, 'fixtures', 'guard.sh')
const GUARD_LINE = '. "$(dirname "$0")/../fixtures/guard.sh"; jbit_scaffold_guard'
const scaffolds = readdirSync(evals, { withFileTypes: true })
  .filter((d) => d.isDirectory() && existsSync(join(evals, d.name, 'scaffold.sh')))
  .map((d) => join(evals, d.name, 'scaffold.sh'))
const fixtures = ['repo.sh', 'exporters.sh'].map((f) => join(evals, 'fixtures', f))

const tmp = mkdtempSync(join(tmpdir(), 'jbit-scaffold-'))
after(() => rmSync(tmp, { recursive: true, force: true }))
// A HOME of our own keeps the user's git config (signing, hooks) out; the ceiling keeps git from looking above tmp.
const home = join(tmp, 'user-home')
mkdirSync(home)
const env = { PATH: process.env.PATH, HOME: home, GIT_CONFIG_NOSYSTEM: '1', GIT_CEILING_DIRECTORIES: tmp, TMPDIR: tmp, LANG: 'C' }
let n = 0
const fresh = (name) => { const d = join(tmp, `${++n}-${name}`); mkdirSync(d, { recursive: true }); return d }
const run = (cmd, args, cwd, extra = {}) => spawnSync(cmd, args, { cwd, env: { ...env, ...extra }, encoding: 'utf8' })
/** Every path under d with its type, mode, size and content hash, so any write shows. */
function listing(d) {
  const out = []
  const walk = (p) => {
    for (const e of readdirSync(p, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      const f = join(p, e.name)
      const s = statSync(f)
      const hash = e.isFile() ? createHash('sha256').update(readFileSync(f)).digest('hex') : ''
      out.push(`${relative(d, f)} ${e.isDirectory() ? 'd' : 'f'} ${s.mode.toString(8)} ${s.size} ${hash}`)
      if (e.isDirectory()) walk(f)
    }
  }
  walk(d)
  return out.join('\n')
}
function assertRefused(r, d, before, label) {
  assert.notEqual(r.status, 0, `${label} should exit non-zero`)
  const lines = r.stderr.split('\n').filter(Boolean)
  assert.equal(lines.length, 1, `${label} should print exactly one stderr line, got: ${r.stderr}`)
  assert.match(lines[0], /^scaffold: refusing to run in /, label)
  assert.equal(r.stdout, '', `${label} prints nothing on stdout`)
  assert.equal(listing(d), before, `${label} left the folder changed`)
}

test('there are scaffolds to check', () => {
  assert.ok(scaffolds.length >= 40, `found only ${scaffolds.length} scaffolds`)
})

test('every scaffold calls the guard before its first write', () => {
  for (const f of [...scaffolds, ...fixtures]) {
    const lines = readFileSync(f, 'utf8').split('\n')
    const at = lines.indexOf(GUARD_LINE)
    assert.ok(at > 0, `${relative(plugin, f)} does not call jbit_scaffold_guard`)
    // Before the guard only the shebang, comments, blank lines and `set -euo pipefail` may come.
    for (const line of lines.slice(0, at)) {
      assert.match(line, /^(#.*|\s*|set -euo pipefail)$/, `${relative(plugin, f)} runs "${line}" before the guard`)
    }
  }
})

test('every scaffold refuses in a non-empty folder and leaves it byte-identical', () => {
  for (const f of scaffolds) {
    const d = fresh('nonempty')
    writeFileSync(join(d, 'notes.txt'), 'keep me\n')
    mkdirSync(join(d, 'docs'))
    writeFileSync(join(d, 'docs', 'PLAN.md'), '# Mine\n')
    const before = listing(d)
    assertRefused(run('bash', [f], d), d, before, relative(plugin, f))
  }
})

test('every scaffold refuses inside a git work tree, even in an empty subfolder, and writes nothing', () => {
  const repo = fresh('repo')
  assert.equal(run('git', ['init', '-q'], repo).status, 0)
  writeFileSync(join(repo, 'README.md'), 'a repo\n')
  assert.equal(run('git', ['add', '-A'], repo).status, 0)
  assert.equal(run('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-qm', 'init'], repo).status, 0)
  const head = run('git', ['rev-parse', 'HEAD'], repo).stdout
  for (const f of scaffolds) {
    const d = join(repo, `empty-${++n}`)
    mkdirSync(d)
    const before = listing(repo)
    assertRefused(run('bash', [f], d), repo, before, `${relative(plugin, f)} in a repo`)
  }
  assert.equal(run('git', ['rev-parse', 'HEAD'], repo).stdout, head, 'no commit landed in the repo')
})

test('the guard passes in an empty folder outside any repo, and every scaffold then builds its project', () => {
  const g = fresh('guard-only')
  const r = run('bash', ['-c', `set -euo pipefail; . "${GUARD}"; jbit_scaffold_guard; echo passed`], g)
  assert.equal(r.status, 0, r.stderr)
  assert.equal(r.stdout, 'passed\n')
  assert.equal(r.stderr, '')
  for (const f of scaffolds) {
    const d = fresh('empty')
    const s = run('bash', [f], d)
    assert.equal(s.status, 0, `${relative(plugin, f)} failed in an empty folder: ${s.stderr}`)
    assert.ok(existsSync(join(d, '.git')), `${relative(plugin, f)} made its repo`)
  }
})

test("the harness's own folder passes: empty <run>/home/cwd under a decoy repo at HOME", () => {
  // `claude plugin eval --scaffold` runs the scaffold in <run>/home/cwd with HOME=<run>/home,
  // TMPDIR=<run>/tmp and an empty git repo at HOME.
  const runDir = fresh('harness')
  const hhome = join(runDir, 'home')
  const cwd = join(hhome, 'cwd')
  mkdirSync(cwd, { recursive: true })
  mkdirSync(join(runDir, 'tmp'))
  assert.equal(run('git', ['init', '-q'], hhome, { HOME: hhome }).status, 0)
  const harness = { HOME: hhome, TMPDIR: join(runDir, 'tmp') }
  const f = scaffolds.find((p) => p.endsWith(join('trigger-stage', 'scaffold.sh')))
  const s = run('bash', [f], cwd, harness)
  assert.equal(s.status, 0, s.stderr)
  assert.ok(existsSync(join(cwd, '.git', 'HEAD')), 'the scaffold made its own nested repo')
  assert.equal(run('git', ['rev-parse', '--verify', '-q', 'HEAD'], hhome, harness).status, 1, 'nothing was committed into the decoy repo')
  // The exception is that exact layout: another folder in the decoy repo still refuses.
  const other = join(hhome, 'elsewhere')
  mkdirSync(other)
  const before = listing(hhome)
  assertRefused(run('bash', [f], other, harness), hhome, before, 'a folder beside cwd')
})
