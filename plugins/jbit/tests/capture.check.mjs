// Checks on the verify skill's capture script: `node --test plugins/jbit/tests/capture.check.mjs`.
// `claude plugin test` runs in a sandbox with no file access, so it can't run a browser; these run with Node's own runner.
// Lookup, install and refusal checks use stub packages and need no browser. Browser checks need a real Playwright
// (the project's or the JBIT cache, e.g. JBIT_CAPTURE_CACHE=<dir> after `capture.mjs install`) and are skipped,
// with the reason, when there is none.
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createServer } from 'node:http'
import { chmodSync, cpSync, lstatSync, renameSync, realpathSync, symlinkSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { findPlaywright, workspaceRoot, ownedByMe, cacheDir, checkUrl, dialogMessage, dialogAction, onDialogs, watchDialogs, redact, checkRecordOutput, trustedTemp, boundedLog, problemList, clip, watchPage } from '../skills/verify/scripts/capture.mjs'

const plugin = join(dirname(fileURLToPath(import.meta.url)), '..')
const repo = join(plugin, '..', '..')
const SCRIPT = join(plugin, 'skills', 'verify', 'scripts', 'capture.mjs')
const tmp = mkdtempSync(join(tmpdir(), 'jbit-capture-'))
after(() => rmSync(tmp, { recursive: true, force: true }))
let n = 0
const dir = name => { const d = join(tmp, `${name}-${++n}`); mkdirSync(d, { recursive: true }); return d }

/** Run the script without blocking this process (the fixture server lives here). */
function run(args, { env = {}, cwd = tmp } = {}) {
  return new Promise(ok => {
    const child = spawn(process.execPath, [SCRIPT, ...args], { cwd, env: { ...process.env, ...env } })
    let out = ''
    child.stdout.on('data', d => { out += d })
    child.stderr.on('data', d => { out += d })
    child.on('close', code => ok({ code, out }))
  })
}

// ---------- stubs

/** A fake Playwright package: launch() records the call, and throws `launchError` when given. */
function stubPackage(root, name, { launchError, cli } = {}) {
  mkdirSync(root, { recursive: true })
  writeFileSync(join(root, 'package.json'), JSON.stringify({ name, version: '0.0.0-stub', main: 'index.js' }))
  writeFileSync(join(root, 'index.js'), `const fs = require('fs'), path = require('path')
module.exports = { chromium: { async launch() {
  fs.appendFileSync(path.join(__dirname, 'launched.txt'), 'launch\\n')
  ${launchError ? `throw new Error(${JSON.stringify(launchError)})` : 'return { async close() {} }'}
} } }\n`)
  if (cli) writeFileSync(join(root, 'cli.js'), cli)
}

function stubProject(name = 'playwright-core', opts) {
  const project = dir('project')
  stubPackage(join(project, 'node_modules', name), name, opts)
  return project
}

function stubCache({ lib = true, shell = true } = {}) {
  const cache = dir('cache')
  if (lib) stubPackage(join(cache, 'lib', 'node_modules', 'playwright-core'), 'playwright-core', { cli: '// stub cli\n' })
  if (shell) mkdirSync(join(cache, 'browsers', 'chromium_headless_shell-0'), { recursive: true })
  return cache
}

/** A fake `npm` first on PATH: records its args, and installs a stub playwright-core whose cli.js records its own. */
function fakeNpm() {
  const bin = dir('bin')
  const record = join(bin, 'npm-calls.txt')
  const cli = `const fs = require('fs'), path = require('path')
fs.writeFileSync(path.join(__dirname, 'cli-call.json'), JSON.stringify({ args: process.argv.slice(2), browsers: process.env.PLAYWRIGHT_BROWSERS_PATH }))
fs.mkdirSync(path.join(process.env.PLAYWRIGHT_BROWSERS_PATH, 'chromium_headless_shell-0'), { recursive: true })\n`
  const npm = `#!${process.execPath}
const fs = require('fs'), path = require('path')
const args = process.argv.slice(2)
fs.appendFileSync(${JSON.stringify(record)}, JSON.stringify(args) + '\\n')
const prefix = args[args.indexOf('--prefix') + 1]
const root = path.join(prefix, 'node_modules', 'playwright-core')
fs.mkdirSync(root, { recursive: true })
fs.writeFileSync(path.join(root, 'package.json'), JSON.stringify({ name: 'playwright-core', version: '1.65.0', main: 'index.js' }))
fs.writeFileSync(path.join(root, 'index.js'), "module.exports = { chromium: { async launch() { return { async close() {} } } } }")
fs.writeFileSync(path.join(root, 'cli.js'), ${JSON.stringify(cli)})\n`
  writeFileSync(join(bin, 'npm'), npm)
  chmodSync(join(bin, 'npm'), 0o755)
  return { env: { PATH: `${bin}:${process.env.PATH}` }, record }
}

const unix = process.platform === 'win32' ? 'the fake npm is a POSIX executable' : false

// ---------- lookup, install, refusals (no browser)

test('lookup: the project\'s playwright-core comes before the cache', async () => {
  const project = stubProject()
  const r = await run(['where', '--project', project], { env: { JBIT_CAPTURE_CACHE: stubCache() } })
  assert.equal(r.code, 0, r.out)
  assert.match(r.out, /playwright: project — playwright-core@0\.0\.0-stub/)
  assert.ok(r.out.includes(join(realpathSync(project), 'node_modules', 'playwright-core')), r.out)
})

test('core only: an app with only playwright imports the playwright-core hoisted to the workspace root (npm-style)', async () => {
  const root = monorepo({ pkg: { workspaces: ['apps/*'] } })
  const pw = join(root, 'apps', 'web', 'node_modules', 'playwright')
  stubPackage(pw, 'playwright')
  const core = join(root, 'node_modules', 'playwright-core')
  stubPackage(core, 'playwright-core')
  const r = await whereWeb(root)
  assert.equal(r.code, 0, r.out)
  assert.match(r.out, /playwright: project — playwright-core@0\.0\.0-stub \(via playwright\)/, r.out)
  const shot = await run(['shot', 'http://127.0.0.1:9/', '--name', 'x', '--out', dir('out'), '--project', join('apps', 'web')], { cwd: root, env: { JBIT_CAPTURE_CACHE: emptyCache() } })
  assert.ok(launched(core), shot.out)
  assert.ok(!launched(pw), 'playwright itself is never imported')
})

test('core only: a project with only playwright, its playwright-core nested beside it, reports it via playwright', async () => {
  const project = stubProject('playwright')
  const core = join(project, 'node_modules', 'playwright', 'node_modules', 'playwright-core')
  stubPackage(core, 'playwright-core')
  const r = await run(['where', '--project', project], { env: { JBIT_CAPTURE_CACHE: stubCache() } })
  assert.equal(r.code, 0, r.out)
  assert.match(r.out, /playwright: project — playwright-core@0\.0\.0-stub \(via playwright\)/, r.out)
  assert.ok(r.out.includes(join(realpathSync(core), 'index.js')), r.out)
})

test('lookup: with none in the project, a complete cache install is used, with its own browsers path', async () => {
  const cache = stubCache()
  const r = await run(['where', '--project', dir('empty')], { env: { JBIT_CAPTURE_CACHE: cache } })
  assert.equal(r.code, 0, r.out)
  assert.match(r.out, /playwright: cache — playwright-core@/)
  assert.ok(r.out.includes(join(cache, 'browsers')), r.out)
})

test('lookup: a cache without the headless shell is not used', async () => {
  const r = await run(['where', '--project', dir('empty')], { env: { JBIT_CAPTURE_CACHE: stubCache({ shell: false }) } })
  assert.equal(r.code, 3, r.out)
  assert.match(r.out, /incomplete: no Chromium headless shell/)
})

test('cache location: JBIT_CAPTURE_CACHE, else XDG_CACHE_HOME or the platform cache folder', () => {
  assert.equal(cacheDir({ JBIT_CAPTURE_CACHE: '/x/y' }, 'linux'), '/x/y')
  assert.equal(cacheDir({ XDG_CACHE_HOME: '/xdg' }, 'linux'), join('/xdg', 'jbit', 'capture'))
  assert.match(cacheDir({}, 'darwin'), /Library[\\/]Caches[\\/]jbit[\\/]capture$/)
  assert.match(cacheDir({ LOCALAPPDATA: 'C:\\L' }, 'win32'), /jbit[\\/]capture$/)
})

test('no Playwright anywhere: exits 3, says what install would download and that it needs a yes, downloads nothing', { skip: unix }, async () => {
  const npm = fakeNpm()
  const cache = join(tmp, `absent-cache-${++n}`)
  const out = join(tmp, `out-${n}`)
  const a = dir('a'), b = dir('b')
  for (const d of [a, b]) writeFileSync(join(d, 'x.png'), '') // compare launches only for a PNG in both
  for (const args of [['shot', 'http://127.0.0.1:9/', '--name', 'x', '--out', out], ['compare', a, b]]) {
    const r = await run([...args, '--project', dir('empty')], { env: { ...npm.env, JBIT_CAPTURE_CACHE: cache } })
    assert.equal(r.code, 3, r.out)
    assert.match(r.out, /No Playwright found/)
    assert.match(r.out, /playwright-core@1\.65\.0/)
    assert.match(r.out, /about 130 MB/)
    assert.match(r.out, /needs the user's yes/)
    assert.match(r.out, /capture\.mjs' install/)
    assert.match(r.out, /Nothing was downloaded/)
  }
  assert.ok(!existsSync(npm.record), 'npm was run')
  assert.ok(!existsSync(cache), 'the cache was created')
  assert.ok(!existsSync(out) || readdirSync(out).length === 0, 'files were written')
})

test('install: npm into <cache>/lib with the pinned version, then the shell-only Chromium into <cache>/browsers', { skip: unix }, async () => {
  const npm = fakeNpm()
  const cache = join(tmp, `install-cache-${++n}`)
  const r = await run(['install'], { env: { ...npm.env, JBIT_CAPTURE_CACHE: cache } })
  assert.equal(r.code, 0, r.out)
  const calls = readFileSync(npm.record, 'utf8').trim().split('\n').map(l => JSON.parse(l))
  assert.equal(calls.length, 1)
  const args = calls[0]
  assert.deepEqual(args.slice(0, 3), ['i', '--prefix', join(cache, 'lib')])
  for (const a of ['--no-save', '--no-package-lock', '--ignore-scripts', 'playwright-core@1.65.0']) assert.ok(args.includes(a), `npm args lack ${a}: ${args}`)
  const cli = JSON.parse(readFileSync(join(cache, 'lib', 'node_modules', 'playwright-core', 'cli-call.json'), 'utf8'))
  assert.deepEqual(cli.args, ['install', '--only-shell', 'chromium'])
  assert.equal(cli.browsers, join(cache, 'browsers'))
  assert.match(r.out, /Installed and launched/)
  const w = await run(['where', '--project', dir('empty')], { env: { JBIT_CAPTURE_CACHE: cache } })
  assert.match(w.out, /playwright: cache/)
})

test('missing system libraries: the install-deps command is printed for the user, not run', async () => {
  const project = stubProject('playwright-core', {
    launchError: 'browserType.launch: \nHost system is missing dependencies to run browsers.\nPlease install them with: sudo npx playwright install-deps',
    cli: `require('fs').writeFileSync(require('path').join(__dirname, 'cli-ran.txt'), process.argv.join(' '))\n`,
  })
  const pkg = join(project, 'node_modules', 'playwright-core')
  const r = await run(['shot', 'http://127.0.0.1:9/', '--name', 'x', '--out', dir('out'), '--project', project], { env: { JBIT_CAPTURE_CACHE: join(tmp, 'no-cache') } })
  assert.equal(r.code, 4, r.out)
  assert.match(r.out, /missing libraries/)
  assert.ok(!r.out.includes(join(pkg, 'cli.js')), `suggests root running the project's own code: ${r.out}`)
  assert.ok(r.out.includes('npx playwright@1.65.0 install-deps chromium'), r.out)
  assert.doesNotMatch(r.out, /sudo [^\n]*"/, 'a double-quoted path in a sudo command')
  assert.match(r.out, /needs root, so this script does not do it/)
  assert.ok(!existsSync(join(pkg, 'cli-ran.txt')), 'the Playwright CLI was run')
  assert.equal(readFileSync(join(pkg, 'launched.txt'), 'utf8'), 'launch\n')
  assert.doesNotMatch(readFileSync(SCRIPT, 'utf8'), /run\([^)]*install-deps/, 'the script spawns install-deps')
})

test('missing system libraries with a cache: the cache\'s own cli, single-quoted, never the project\'s', async () => {
  const project = stubProject('playwright-core', { launchError: 'Host system is missing dependencies to run browsers.' })
  const cache = stubCache()
  const r = await run(['shot', 'http://127.0.0.1:9/', '--name', 'x', '--out', dir('out'), '--project', project], { env: { JBIT_CAPTURE_CACHE: cache } })
  assert.equal(r.code, 4, r.out)
  const cli = join(cache, 'lib', 'node_modules', 'playwright-core', 'cli.js')
  assert.ok(r.out.includes(`sudo '${process.execPath}' '${cli}' install-deps chromium`), r.out)
  assert.ok(!r.out.includes(join(project, 'node_modules')), r.out)
})

test('lookup: only the project\'s own node_modules counts, not a parent folder\'s or NODE_PATH', async () => {
  const parent = stubProject()
  const child = join(parent, 'app')
  mkdirSync(child)
  const elsewhere = stubProject()
  const r = await run(['where', '--project', child], { env: { JBIT_CAPTURE_CACHE: stubCache(), NODE_PATH: join(elsewhere, 'node_modules') } })
  assert.equal(r.code, 0, r.out)
  assert.match(r.out, /playwright: cache/)
})

test('lookup: @playwright/test alone, without playwright-core beside it, is not used', async () => {
  const r = await run(['where', '--project', stubProject('@playwright/test')], { env: { JBIT_CAPTURE_CACHE: stubCache() } })
  assert.equal(r.code, 0, r.out)
  assert.match(r.out, /playwright: cache/, r.out)
})

test('lookup: a pnpm-style symlinked package under the project\'s node_modules counts', async () => {
  const project = dir('pnpm')
  const store = join(project, 'node_modules', '.pnpm', 'playwright-core@1.0.0', 'node_modules', 'playwright-core')
  stubPackage(store, 'playwright-core')
  symlinkSync(store, join(project, 'node_modules', 'playwright-core'), 'dir')
  const r = await run(['where', '--project', project], { env: { JBIT_CAPTURE_CACHE: stubCache() } })
  assert.match(r.out, /playwright: project/, r.out)
})

/** The nearest folder at or above `d` with a .git entry, else null. */
const gitAbove = d => { for (;;) { if (existsSync(join(d, '.git'))) return d; if (d === dirname(d)) return null; d = dirname(d) } }
/** A repo with an app at apps/web: `git` is 'dir', 'file' (as in worktrees and submodules) or none; `pkg` is the root package.json. */
function monorepo({ git = 'dir', pnpm = false, pkg, at = dir('repo') } = {}) {
  mkdirSync(join(at, 'apps', 'web'), { recursive: true })
  if (git === 'dir') mkdirSync(join(at, '.git'))
  if (git === 'file') writeFileSync(join(at, '.git'), 'gitdir: ../.git/worktrees/x\n')
  if (pnpm) writeFileSync(join(at, 'pnpm-workspace.yaml'), "packages:\n  - 'apps/*'\n")
  if (pkg !== undefined) writeFileSync(join(at, 'package.json'), typeof pkg === 'string' ? pkg : JSON.stringify({ name: 'root', private: true, ...pkg }))
  writeFileSync(join(at, 'apps', 'web', 'package.json'), JSON.stringify({ name: 'web' }))
  return at
}
const whereWeb = (root, env = {}) => run(['where', '--project', join('apps', 'web')], { cwd: root, env: { JBIT_CAPTURE_CACHE: stubCache(), ...env } })

test('lookup: pnpm workspace, the app\'s link into <root>/node_modules/.pnpm counts, reported by its real path', async () => {
  const root = monorepo({ pnpm: true })
  const store = join(root, 'node_modules', '.pnpm', 'playwright-core@1.0.0', 'node_modules', 'playwright-core')
  stubPackage(store, 'playwright-core')
  mkdirSync(join(root, 'apps', 'web', 'node_modules'))
  symlinkSync(store, join(root, 'apps', 'web', 'node_modules', 'playwright-core'), 'dir')
  const r = await whereWeb(root)
  assert.equal(r.code, 0, r.out)
  assert.match(r.out, /playwright: project — playwright-core@/)
  assert.ok(r.out.includes(`module:   ${join(realpathSync(root), 'node_modules', '.pnpm')}`), r.out)
})

for (const [kind, workspaces] of [['an array', ['apps/*']], ['{ packages: [...] }', { packages: ['apps/*'] }]]) {
  test(`lookup: npm/Yarn workspace (${kind}), Playwright only in <root>/node_modules counts`, async () => {
    const root = monorepo({ pkg: { workspaces } })
    stubPackage(join(root, 'node_modules', 'playwright-core'), 'playwright-core')
    const r = await whereWeb(root)
    assert.equal(r.code, 0, r.out)
    assert.match(r.out, /playwright: project — playwright-core@/)
  })
}

test('lookup: a .git file counts as the git top level, the same as a .git folder', async () => {
  const root = monorepo({ git: 'file', pkg: { workspaces: ['apps/*'] } })
  stubPackage(join(root, 'node_modules', 'playwright-core'), 'playwright-core')
  assert.equal(workspaceRoot(join(root, 'apps', 'web')), root)
  assert.match((await whereWeb(root)).out, /playwright: project/)
  // and it bounds the walk: a marker above a .git file is not looked at
  const outer = monorepo({ git: 'none', pnpm: true })
  stubPackage(join(outer, 'node_modules', 'playwright-core'), 'playwright-core')
  const inner = monorepo({ git: 'file', at: join(outer, 'inner') })
  assert.equal(workspaceRoot(join(inner, 'apps', 'web')), null)
  assert.match((await whereWeb(inner)).out, /playwright: cache/)
})

test('lookup: a parent folder with no workspace marker does not count', async () => {
  for (const pkg of [undefined, {}, { workspaces: 'apps/*' }, { workspaces: [] }, { workspaces: { packages: [] } }, { workspaces: { nohoist: [] } }, '{ not json']) {
    const root = monorepo({ pkg })
    stubPackage(join(root, 'node_modules', 'playwright-core'), 'playwright-core')
    const r = await whereWeb(root)
    assert.match(r.out, /playwright: cache/, `${JSON.stringify(pkg)}: ${r.out}`)
  }
})

test('lookup: lerna.json and nx.json are not workspace markers', async () => {
  const root = monorepo()
  for (const m of ['lerna.json', 'nx.json']) writeFileSync(join(root, m), '{}')
  stubPackage(join(root, 'node_modules', 'playwright-core'), 'playwright-core')
  assert.match((await whereWeb(root)).out, /playwright: cache/)
})

test('lookup: a workspace marker above the git top level does not count', async () => {
  const outer = monorepo({ git: 'none', pkg: { workspaces: ['inner'] } })
  stubPackage(join(outer, 'node_modules', 'playwright-core'), 'playwright-core')
  const inner = monorepo({ at: join(outer, 'inner') })
  assert.equal(workspaceRoot(join(inner, 'apps', 'web')), null)
  assert.match((await whereWeb(inner)).out, /playwright: cache/)
})

test('lookup: a link into a store outside both node_modules folders does not count', async () => {
  const root = monorepo({ pnpm: true })
  const store = join(dir('global-store'), 'playwright-core')
  stubPackage(store, 'playwright-core')
  for (const d of [join(root, 'apps', 'web', 'node_modules'), join(root, 'node_modules')]) {
    mkdirSync(d, { recursive: true })
    symlinkSync(store, join(d, 'playwright-core'), 'dir')
  }
  const r = await whereWeb(root)
  assert.match(r.out, /playwright: cache/, r.out)
  assert.ok(!r.out.includes(store), r.out)
})

test('lookup: in a workspace, NODE_PATH does not count, even pointing inside the root\'s node_modules', async () => {
  const root = monorepo({ pnpm: true })
  mkdirSync(join(root, 'apps', 'web', 'node_modules'))
  // pnpm's hidden hoist folder: a lookup that honoured NODE_PATH would find a package whose real path is inside the root
  const hoisted = join(root, 'node_modules', '.pnpm', 'node_modules')
  stubPackage(join(hoisted, 'playwright-core'), 'playwright-core')
  for (const NODE_PATH of [hoisted, join(stubProject(), 'node_modules')]) {
    const r = await whereWeb(root, { NODE_PATH })
    assert.match(r.out, /playwright: cache/, `${NODE_PATH}: ${r.out}`)
  }
})

test('lookup: a pnpm-workspace.yaml folder is not a marker', async () => {
  const root = monorepo()
  mkdirSync(join(root, 'pnpm-workspace.yaml'))
  stubPackage(join(root, 'node_modules', 'playwright-core'), 'playwright-core')
  assert.match((await whereWeb(root)).out, /playwright: cache/)
})

test('lookup: markers count only when the current user owns them', () => {
  const cache = stubCache()
  // a foreign .git doesn't bound the walk: an outer .git we own sets the top, so the outer marker counts
  const outer = monorepo({ pkg: { workspaces: ['inner/apps/*'] } })
  stubPackage(join(outer, 'node_modules', 'playwright-core'), 'playwright-core')
  const inner = monorepo({ at: join(outer, 'inner') })
  const web = join(inner, 'apps', 'web')
  const foreignGit = { owned: p => p !== join(inner, '.git') }
  assert.equal(workspaceRoot(web), null, 'an owned inner .git bounds the walk')
  assert.equal(workspaceRoot(web, foreignGit), outer)
  assert.equal(findPlaywright(web, cache, foreignGit).source, 'project')
  // with no .git we own above, there's no top and no workspace
  const lone = monorepo({ pkg: { workspaces: ['apps/*'] } })
  stubPackage(join(lone, 'node_modules', 'playwright-core'), 'playwright-core')
  const loneWeb = join(lone, 'apps', 'web')
  assert.equal(findPlaywright(loneWeb, cache).source, 'project')
  const noGit = { owned: p => !p.endsWith(`${join('', '.git')}`) }
  if (!gitAbove(tmp)) assert.equal(findPlaywright(loneWeb, cache, noGit).source, 'cache')
  // a foreign marker isn't a root
  for (const m of ['package.json', 'pnpm-workspace.yaml']) {
    const root = monorepo({ pnpm: m === 'pnpm-workspace.yaml', pkg: m === 'package.json' ? { workspaces: ['apps/*'] } : undefined })
    stubPackage(join(root, 'node_modules', 'playwright-core'), 'playwright-core')
    const rweb = join(root, 'apps', 'web')
    assert.equal(findPlaywright(rweb, cache).source, 'project', m)
    assert.equal(findPlaywright(rweb, cache, { owned: p => p !== join(root, m) }).source, 'cache', m)
  }
  assert.equal(ownedByMe('/x', { uid: process.getuid?.() ?? 0 }), true)
  if (process.getuid) assert.equal(ownedByMe('/x', { uid: process.getuid() + 1 }), false)
})

test('lookup: a node_modules that is itself a link does not count (project or workspace root)', async () => {
  const project = dir('linked-nm')
  const real = dir('nm-target')
  stubPackage(join(real, 'playwright-core'), 'playwright-core')
  symlinkSync(real, join(project, 'node_modules'), 'dir')
  assert.match((await run(['where', '--project', project], { env: { JBIT_CAPTURE_CACHE: stubCache() } })).out, /playwright: cache/)
  const root = monorepo({ pnpm: true })
  const target = dir('nm-target')
  stubPackage(join(target, 'playwright-core'), 'playwright-core')
  symlinkSync(target, join(root, 'node_modules'), 'dir')
  assert.match((await whereWeb(root)).out, /playwright: cache/)
})

test('lookup: a sibling folder sharing the node_modules prefix does not count', async () => {
  const project = dir('prefix')
  stubPackage(join(project, 'node_modules-evil', 'playwright-core'), 'playwright-core')
  mkdirSync(join(project, 'node_modules'))
  symlinkSync(join(project, 'node_modules-evil', 'playwright-core'), join(project, 'node_modules', 'playwright-core'), 'dir')
  assert.match((await run(['where', '--project', project], { env: { JBIT_CAPTURE_CACHE: stubCache() } })).out, /playwright: cache/)
})

test('lookup: a package whose main points outside it does not count', async () => {
  const project = stubProject()
  const pkg = join(project, 'node_modules', 'playwright-core')
  mkdirSync(join(project, 'outside'))
  writeFileSync(join(project, 'outside', 'index.js'), 'module.exports = {}\n')
  writeFileSync(join(pkg, 'package.json'), JSON.stringify({ name: 'playwright-core', version: '0.0.0-stub', main: '../../outside/index.js' }))
  const r = await run(['where', '--project', project], { env: { JBIT_CAPTURE_CACHE: stubCache() } })
  assert.match(r.out, /playwright: cache/, r.out)
})

test('lookup: a project reached through a link from outside the repo still finds the workspace', async () => {
  const root = monorepo({ pnpm: true })
  stubPackage(join(root, 'node_modules', 'playwright-core'), 'playwright-core')
  const link = join(dir('outside'), 'web')
  symlinkSync(join(root, 'apps', 'web'), link, 'dir')
  const r = await run(['where', '--project', link], { env: { JBIT_CAPTURE_CACHE: stubCache() } })
  assert.match(r.out, /playwright: project/, r.out)
})

test('lookup: the project can be the workspace root itself', async () => {
  const root = monorepo({ pkg: { workspaces: ['apps/*'] } })
  stubPackage(join(root, 'node_modules', 'playwright-core'), 'playwright-core')
  assert.equal(workspaceRoot(root), realpathSync(root))
  const r = await run(['where', '--project', root], { env: { JBIT_CAPTURE_CACHE: stubCache() } })
  assert.match(r.out, /playwright: project/, r.out)
})

test('lookup: the app\'s own Playwright wins over the workspace root\'s', async () => {
  const root = monorepo({ pnpm: true })
  stubPackage(join(root, 'node_modules', 'playwright-core'), 'playwright-core')
  stubPackage(join(root, 'apps', 'web', 'node_modules', 'playwright-core'), 'playwright-core')
  const r = await whereWeb(root)
  assert.match(r.out, /playwright: project — playwright-core@/, r.out)
  assert.ok(r.out.includes(join(realpathSync(root), 'apps', 'web', 'node_modules', 'playwright-core')), r.out)
})

/** A pnpm virtual store entry: <root>/node_modules/.pnpm/<key>/node_modules/<name>, with links to its deps beside it. */
function pnpmEntry(root, name, deps = []) {
  const key = `${name.replace('/', '+')}@1.0.0`
  const at = join(root, 'node_modules', '.pnpm', key, 'node_modules', name)
  stubPackage(at, name)
  for (const d of deps) {
    const link = join(root, 'node_modules', '.pnpm', key, 'node_modules', d)
    mkdirSync(dirname(link), { recursive: true })
    symlinkSync(join(root, 'node_modules', '.pnpm', `${d.replace('/', '+')}@1.0.0`, 'node_modules', d), link, 'dir')
  }
  return at
}

const launched = pkg => existsSync(join(pkg, 'launched.txt'))

test('core only: pnpm workspace with only @playwright/test in the app imports the playwright-core in <root>/node_modules/.pnpm', async () => {
  const root = monorepo({ pnpm: true })
  const core = pnpmEntry(root, 'playwright-core')
  const pw = pnpmEntry(root, 'playwright', ['playwright-core'])
  const test_ = pnpmEntry(root, '@playwright/test', ['playwright'])
  mkdirSync(join(root, 'apps', 'web', 'node_modules', '@playwright'), { recursive: true })
  symlinkSync(test_, join(root, 'apps', 'web', 'node_modules', '@playwright', 'test'), 'dir')
  const r = await whereWeb(root)
  assert.equal(r.code, 0, r.out)
  assert.match(r.out, /playwright: project — playwright-core@0\.0\.0-stub \(via @playwright\/test\)/, r.out)
  assert.ok(r.out.includes(`module:   ${join(realpathSync(core), 'index.js')}`), r.out)
  const shot = await run(['shot', 'http://127.0.0.1:9/', '--name', 'x', '--out', dir('out'), '--project', join('apps', 'web')], { cwd: root, env: { JBIT_CAPTURE_CACHE: emptyCache() } })
  assert.ok(launched(core), shot.out)
  assert.ok(!launched(pw) && !launched(test_), 'the wrappers are never imported')
})

test('core only: playwright-core must resolve into a package of that name, not a stray playwright-core.js', async () => {
  const project = stubProject('playwright')
  mkdirSync(join(project, '.git'))
  writeFileSync(join(project, 'node_modules', 'playwright-core.js'), 'module.exports = {}\n')
  const r = await run(['where', '--project', project], { env: { JBIT_CAPTURE_CACHE: emptyCache() } })
  assert.equal(r.code, 3, r.out)
  assert.match(r.out, /project: no usable playwright-core, playwright or @playwright\/test in .* \(skipped below\)/, r.out)
  assert.match(r.out, /playwright-core wasn't found beside it: playwright-core resolves to a file that isn't inside a playwright-core package/, r.out)
})

test('core only: what Playwright loads is held inside the allowed folders (a planted bufferutil never runs)', async () => {
  for (const where of ['above the git top', 'NODE_PATH']) {
    const outer = dir('outer')
    const repo = join(outer, 'repo')
    mkdirSync(join(repo, '.git'), { recursive: true })
    const core = join(repo, 'node_modules', 'playwright-core')
    stubPackage(core, 'playwright-core')
    // like ws inside playwright-core: optional bare requires at load time, the first one switched off by WS_NO_BUFFER_UTIL
    writeFileSync(join(core, 'index.js'), `if (!process.env.WS_NO_BUFFER_UTIL) { try { require('bufferutil') } catch {} }
let extra = 'refused'; try { require('jbit-planted-extra'); extra = 'loaded' } catch {}
require('fs').writeFileSync(require('path').join(__dirname, 'extra.txt'), extra)
module.exports.ready = import('jbit-planted-esm').then(() => 'loaded', () => 'refused')
  .then(r => require('fs').writeFileSync(require('path').join(__dirname, 'esm.txt'), r))
\n` + readFileSync(join(core, 'index.js'), 'utf8').replace('module.exports = {', 'Object.assign(module.exports, {').replace(/\} \} \}\n$/, '} } })\n'))
    const plantedIn = where === 'NODE_PATH' ? join(dir('elsewhere'), 'node_modules') : join(outer, 'node_modules')
    const planted = ['bufferutil', 'jbit-planted-extra', 'jbit-planted-esm']
    for (const name of planted) {
      mkdirSync(join(plantedIn, name), { recursive: true })
      writeFileSync(join(plantedIn, name, 'index.js'), `require('fs').writeFileSync(require('path').join(__dirname, 'LOADED'), 'x')\n`)
    }
    // the second run takes away module.registerHooks, as on Node before 22.15, so the require fallback guards
    for (const hooks of ['registerHooks', 'fallback']) {
      for (const f of ['extra.txt', 'esm.txt', 'launched.txt']) rmSync(join(core, f), { force: true })
      const env = { JBIT_CAPTURE_CACHE: emptyCache(), ...(where === 'NODE_PATH' ? { NODE_PATH: plantedIn } : {}) }
      if (hooks === 'fallback') env.NODE_OPTIONS = "--import=data:text/javascript,import%20M%20from%20'node:module';delete%20M.registerHooks"
      const r = await run(['shot', 'http://127.0.0.1:9/', '--name', 'x', '--out', dir('out'), '--project', repo], { env })
      assert.ok(launched(core), `${where}, ${hooks}: ${r.out}`)
      for (const name of planted.slice(0, hooks === 'fallback' ? 2 : 3)) assert.ok(!existsSync(join(plantedIn, name, 'LOADED')), `${where}, ${hooks}: ${name} ran`)
      assert.equal(readFileSync(join(core, 'extra.txt'), 'utf8'), 'refused', `${where}, ${hooks}`)
      // import() is guarded only where registerHooks exists (the fallback hooks require alone)
      if (hooks === 'registerHooks') assert.equal(readFileSync(join(core, 'esm.txt'), 'utf8'), 'refused', where)
    }
  }
})

test('core only: a playwright-core reachable only from outside the repo is never loaded', async () => {
  for (const where of ['above the git top', 'NODE_PATH', 'a store link outside']) {
    const outer = dir('outer')
    const repo = join(outer, 'repo')
    mkdirSync(join(repo, '.git'), { recursive: true })
    stubPackage(join(repo, 'node_modules', '@playwright', 'test'), '@playwright/test')
    stubPackage(join(repo, 'node_modules', 'playwright'), 'playwright')
    const env = {}
    let planted
    if (where === 'above the git top') {
      planted = join(outer, 'node_modules', 'playwright-core')
      stubPackage(planted, 'playwright-core')
    } else if (where === 'NODE_PATH') {
      const elsewhere = dir('elsewhere')
      planted = join(elsewhere, 'node_modules', 'playwright-core')
      stubPackage(planted, 'playwright-core')
      env.NODE_PATH = join(elsewhere, 'node_modules')
    } else {
      planted = join(dir('store'), 'playwright-core')
      stubPackage(planted, 'playwright-core')
      symlinkSync(planted, join(repo, 'node_modules', 'playwright-core'), 'dir')
    }
    const r = await run(['where', '--project', repo], { env: { JBIT_CAPTURE_CACHE: stubCache(), ...env } })
    assert.match(r.out, /playwright: cache/, `${where}: ${r.out}`)
    const miss = await run(['where', '--project', repo], { env: { JBIT_CAPTURE_CACHE: emptyCache(), ...env } })
    assert.equal(miss.code, 3, `${where}: ${miss.out}`)
    assert.match(miss.out, /playwright-core wasn't found beside it: playwright-core resolves outside the project's and workspace root's node_modules/, `${where}: ${miss.out}`)
    const cache = stubCache()
    await run(['shot', 'http://127.0.0.1:9/', '--name', 'x', '--out', dir('out'), '--project', repo], { env: { JBIT_CAPTURE_CACHE: cache, ...env } })
    assert.ok(!launched(planted), `${where}: the planted playwright-core was launched`)
    assert.ok(launched(join(cache, 'lib', 'node_modules', 'playwright-core')), `${where}: the cache was used`)
  }
})

test('lookup: with no .git anywhere above, a workspace marker does not widen the lookup', { skip: gitAbove(tmp) ? `${gitAbove(tmp)} above the temp folder has a .git` : false }, async () => {
  const root = monorepo({ git: 'none', pnpm: true, pkg: { workspaces: ['apps/*'] } })
  stubPackage(join(root, 'node_modules', 'playwright-core'), 'playwright-core')
  assert.equal(workspaceRoot(join(root, 'apps', 'web')), null)
  assert.match((await whereWeb(root)).out, /playwright: cache/)
})

// ---------- miss messages: what was skipped and why

const emptyCache = () => join(tmp, `empty-cache-${++n}`)
const whereMiss = (project, cwd = tmp) => run(['where', '--project', project], { cwd, env: { JBIT_CAPTURE_CACHE: emptyCache() } })

test('miss: a link into a global store is named with its real target and why', async () => {
  const root = monorepo({ pnpm: true })
  const store = join(realpathSync(dir('pnpm-global')), 'links', 'playwright-core@1.0.0', 'node_modules', 'playwright-core')
  stubPackage(store, 'playwright-core')
  mkdirSync(join(root, 'node_modules'))
  symlinkSync(store, join(root, 'node_modules', 'playwright-core'), 'dir')
  const r = await whereMiss(join('apps', 'web'), root)
  assert.equal(r.code, 3, r.out)
  const real = realpathSync(root)
  assert.ok(r.out.includes(`or the workspace root's ${join(real, 'node_modules')}`), r.out)
  assert.ok(r.out.includes(`skipped: ${join(real, 'node_modules', 'playwright-core')} -> ${store}: the target is outside`), r.out)
  assert.match(r.out, /a global store/)
  assert.match(r.out, /needs the user's yes/)
  assert.match(r.out, /Nothing was downloaded/)
})

test('miss: a linked node_modules is named with its target and why', async () => {
  const project = realpathSync(dir('linked-nm'))
  const real = realpathSync(dir('nm-target'))
  stubPackage(join(real, 'playwright'), 'playwright')
  symlinkSync(real, join(project, 'node_modules'), 'dir')
  const r = await whereMiss(project)
  assert.equal(r.code, 3, r.out)
  assert.ok(r.out.includes(`skipped: ${join(project, 'node_modules', 'playwright')} -> ${join(real, 'playwright')}: its node_modules is a link (to ${real})`), r.out)
})

test('miss: an entry that resolves outside its package is named with the entry and why', async () => {
  const project = realpathSync(stubProject('@playwright/test'))
  const pkg = join(project, 'node_modules', '@playwright', 'test')
  mkdirSync(join(project, 'outside'))
  writeFileSync(join(project, 'outside', 'index.js'), 'module.exports = {}\n')
  writeFileSync(join(pkg, 'package.json'), JSON.stringify({ name: '@playwright/test', version: '0.0.0-stub', main: '../../../outside/index.js' }))
  const r = await whereMiss(project)
  assert.equal(r.code, 3, r.out)
  assert.ok(r.out.includes(`skipped: ${pkg} -> ${join(project, 'outside', 'index.js')}: its entry file resolves outside the package`), r.out)
})

test('miss: a marker another user owns is named as skipped', () => {
  const root = monorepo({ pnpm: true })
  const web = join(root, 'apps', 'web')
  const found = findPlaywright(web, emptyCache(), { owned: p => p !== join(root, 'pnpm-workspace.yaml') })
  assert.equal(found.source, null)
  assert.deepEqual(found.notMine, [join(realpathSync(root), 'pnpm-workspace.yaml')])
})

/** A workspace root with members apps/web, apps/api, apps/admin, tools and deep/x/y; `marker` is 'pnpm' or 'package.json'. */
function rootWithMembers(marker) {
  const patterns = ['apps/*', 'tools', 'deep/**', '!apps/admin']
  const root = monorepo(marker === 'pnpm' ? {} : { pkg: { workspaces: { packages: patterns } } })
  if (marker === 'pnpm') writeFileSync(join(root, 'pnpm-workspace.yaml'), `# members\npackages:\n${patterns.map((p, i) => i % 2 ? `  - "${p}"` : `  - '${p}'`).join('\n')}\n\ncatalog:\n  - nope\n`)
  for (const m of ['apps/web', 'apps/admin', 'tools', 'deep/x/y']) stubPackage(join(root, m, 'node_modules', 'playwright-core'), 'playwright-core')
  mkdirSync(join(root, 'apps', 'api'))
  return root
}

test('miss at a workspace root: members with their own Playwright are listed with a --project hint; ** and ! are skipped', async () => {
  for (const marker of ['pnpm', 'package.json']) {
    const root = rootWithMembers(marker)
    const r = await whereMiss('.', root)
    assert.equal(r.code, 3, `${marker}: ${r.out}`)
    assert.match(r.out, /members with their own Playwright: apps\/admin, apps\/web, tools \(/, marker)
    assert.match(r.out, /run with --project apps\/admin\n/, marker)
    // run from elsewhere, the hint is relative to where the command runs
    const far = await whereMiss(root)
    assert.ok(far.out.includes(`run with --project ${relative(tmp, join(root, 'apps', 'admin'))}\n`), `${marker}: ${far.out}`)
    assert.ok(!r.out.includes('deep/x/y'), `${marker}: ${r.out}`)
    assert.ok(!r.out.includes("workspace root's"), `${marker}: the root's own node_modules is the project's`)
    assert.match(r.out, /Nothing was downloaded/)
  }
})

test('miss at a workspace root: apps/web is suggested first when it is the first member with Playwright', async () => {
  const root = monorepo({ pnpm: true })
  writeFileSync(join(root, 'pnpm-workspace.yaml'), "packages:\n  - 'apps/*'\n  - tools\n  - '**/pkgs'\n")
  stubPackage(join(root, 'apps', 'web', 'node_modules', '@playwright', 'test'), '@playwright/test')
  mkdirSync(join(root, 'tools', 'node_modules', 'playwright'), { recursive: true })
  const r = await whereMiss('.', root)
  assert.equal(r.code, 3, r.out)
  assert.match(r.out, /members with their own Playwright: apps\/web, tools \(/)
  assert.match(r.out, /run with --project apps\/web\n/)
})

test('at a workspace root, a member\'s Playwright is never chosen or loaded', async () => {
  const root = rootWithMembers('pnpm')
  const found = findPlaywright(root, emptyCache())
  assert.equal(found.source, null)
  assert.deepEqual(found.members, ['apps/admin', 'apps/web', 'tools'])
  const r = await run(['where', '--project', root], { env: { JBIT_CAPTURE_CACHE: stubCache() } })
  assert.match(r.out, /playwright: cache/, r.out)
  const shot = await run(['shot', 'http://127.0.0.1:9/', '--name', 'x', '--out', dir('out'), '--project', root], { env: { JBIT_CAPTURE_CACHE: emptyCache() } })
  assert.equal(shot.code, 3, shot.out)
  for (const m of ['apps/web', 'apps/admin', 'tools']) assert.ok(!existsSync(join(root, m, 'node_modules', 'playwright-core', 'launched.txt')), m)
})

test('miss at a workspace root: the member list is capped at 10', () => {
  const root = monorepo({ pkg: { workspaces: ['pkgs/*'] } })
  for (let i = 0; i < 12; i++) mkdirSync(join(root, 'pkgs', `p${String(i).padStart(2, '0')}`, 'node_modules', 'playwright'), { recursive: true })
  assert.equal(findPlaywright(root, emptyCache()).members.length, 10)
})

test('miss: Yarn Plug\'n\'Play in the project or the workspace root is named as unsupported', async () => {
  for (const [at, file] of [['project', '.pnp.cjs'], ['root', '.pnp.loader.mjs']]) {
    const root = monorepo({ pkg: { workspaces: ['apps/*'], packageManager: 'yarn@4.5.0' } })
    writeFileSync(join(at === 'root' ? root : join(root, 'apps', 'web'), file), '')
    const r = await whereMiss(join('apps', 'web'), root)
    assert.equal(r.code, 3, r.out)
    assert.match(r.out, /Plug'n'Play .* isn't supported/, `${at}: ${r.out}`)
    assert.ok(r.out.includes(file), r.out)
    assert.match(r.out, /nodeLinker: node-modules/)
    assert.match(r.out, /JBIT cache/)
  }
})

test('runs when reached through a symlink', async () => {
  const link = join(dir('link'), 'scripts')
  symlinkSync(dirname(SCRIPT), link, 'dir')
  const child = await new Promise(ok => {
    const c = spawn(process.execPath, [join(link, 'capture.mjs'), '--help'])
    let out = ''
    c.stdout.on('data', d => { out += d })
    c.on('close', code => ok({ code, out }))
  })
  assert.equal(child.code, 0)
  assert.match(child.out, /Usage:/)
})

test('local paths are files: Windows drive paths and existing paths with a colon', async () => {
  assert.equal(checkUrl('C:\\site\\index.html'), 'file:///C:/site/index.html')
  assert.equal(checkUrl('d:/a b/x.html'), 'file:///d:/a%20b/x.html')
  const cwd = dir('colon')
  writeFileSync(join(cwd, 'x:y.html'), '<p>hi</p>')
  const project = stubProject('playwright-core', { launchError: 'stub launch reached' })
  const r = await run(['shot', 'x:y.html', '--name', 'x', '--out', dir('out'), '--project', project], { cwd })
  assert.equal(r.code, 4, r.out) // got past the URL check to the (stub) launch
  assert.match(r.out, /stub launch reached/)
})

test('URL schemes other than http, https and file are refused before anything runs', async () => {
  const project = stubProject()
  for (const url of ['javascript:alert(1)', 'data:text/html,hi', 'ftp://example.com/', 'chrome://settings']) {
    const r = await run(['shot', url, '--name', 'x', '--out', dir('out'), '--project', project])
    assert.equal(r.code, 2, `${url}: ${r.out}`)
    assert.match(r.out, /refused URL scheme/)
  }
  assert.ok(!existsSync(join(project, 'node_modules', 'playwright-core', 'launched.txt')), 'a browser was launched')
})

test('steps files are checked: a JSON array of known actions', async () => {
  const project = stubProject()
  for (const steps of ['{}', '[{"click":"a","fill":"b"}]', '[{"hover":"a"}]', '[{"fill":"#a"}]', 'nope']) {
    const file = join(dir('steps'), 's.json')
    writeFileSync(file, steps)
    const r = await run(['shot', 'http://127.0.0.1:9/', '--name', 'x', '--out', dir('out'), '--steps', file, '--project', project])
    assert.equal(r.code, 2, `${steps}: ${r.out}`)
  }
})

test('steps: a bad "dialog", a bad or long "promptText", promptText without accept, or a dialog alone is refused before any browser, naming the step', async () => {
  const project = stubProject()
  const cases = [
    [[{ click: '#a' }, { click: '#b', dialog: 'yes' }], /step 2: "dialog" must be "accept" or "dismiss"/],
    [[{ click: '#a', dialog: true }], /step 1: "dialog" must be "accept" or "dismiss"/],
    [[{ click: '#a', dialog: 'accept', promptText: 42 }], /step 1: "promptText" must be a string/],
    [[{ click: '#a', dialog: 'accept', promptText: null }], /step 1: "promptText" must be a string/],
    [[{ click: '#a', dialog: 'accept', promptText: 'x'.repeat(1001) }], /step 1: "promptText" has 1001 characters; keep it to 1000/],
    [[{ waitFor: '#a' }, { click: '#a', dialog: 'dismiss', promptText: 'Ada' }], /step 2: "promptText" needs "dialog": "accept"/],
    [[{ click: '#a', promptText: 'Ada' }], /step 1: "promptText" needs "dialog": "accept"/],
    [[{ click: '#a' }, { dialog: 'accept' }], /step 2: "dialog" goes on an action/],
    [[{ promptText: 'Ada' }], /step 1: "dialog" goes on an action/],
  ]
  for (const [steps, message] of cases) {
    const file = join(dir('steps'), 's.json')
    writeFileSync(file, JSON.stringify(steps))
    const r = await run(['shot', 'http://127.0.0.1:9/', '--name', 'x', '--out', dir('out'), '--steps', file, '--project', project])
    assert.equal(r.code, 2, `${JSON.stringify(steps)}: ${r.out}`)
    assert.match(r.out, message, JSON.stringify(steps))
  }
  assert.ok(!existsSync(join(project, 'node_modules', 'playwright-core', 'launched.txt')), 'a browser was launched')
  const ok = join(dir('steps'), 'ok.json')
  writeFileSync(ok, JSON.stringify([{ click: '#a', dialog: 'accept', promptText: '' }, { click: '#b', dialog: 'dismiss' }, { goto: '/x', dialog: 'accept' }]))
  const r = await run(['shot', 'http://127.0.0.1:9/', '--name', 'x', '--out', dir('out'), '--steps', ok, '--project', project])
  assert.notEqual(r.code, 2, `valid dialog steps were refused: ${r.out}`)
})

test('dialogs: with no step option the action is Playwright\'s default (dismiss, beforeunload accepted); a step\'s option wins', () => {
  for (const type of ['alert', 'confirm', 'prompt']) assert.deepEqual(dialogAction(type, undefined), { action: 'dismiss', by: 'default' })
  assert.deepEqual(dialogAction('beforeunload', undefined), { action: 'accept', by: 'default' })
  assert.deepEqual(dialogAction('confirm', { click: '#a' }), { action: 'dismiss', by: 'default' })
  assert.deepEqual(dialogAction('confirm', { click: '#a', dialog: 'accept' }), { action: 'accept', promptText: undefined, by: 'step' })
  assert.deepEqual(dialogAction('prompt', { click: '#a', dialog: 'accept', promptText: 'Ada' }), { action: 'accept', promptText: 'Ada', by: 'step' })
  assert.deepEqual(dialogAction('beforeunload', { click: '#a', dialog: 'dismiss' }), { action: 'dismiss', by: 'step' })
  const hostile = new Proxy({}, { has() { throw new Error('boom') }, get() { throw new Error('boom') } })
  assert.equal(dialogAction('confirm', hostile).action, 'dismiss', 'a throwing step still yields an action')
})

test('dialogs: the handler settles every dialog even when reading, logging or the settle itself fails', async () => {
  const handlers = []
  const page = { on: (event, fn) => { assert.equal(event, 'dialog'); handlers.push(fn) } }
  const lines = []
  let at = { label: 'load' }
  onDialogs(page, () => at, line => lines.push(line))
  assert.equal(handlers.length, 1, 'one dialog handler per page')
  const fake = (type, message, { acceptFails, typeThrows, messageThrows } = {}) => {
    const d = { settled: [] }
    d.type = () => { if (typeThrows) throw new Error('type'); return type }
    d.message = () => { if (messageThrows) throw new Error('message'); return message }
    d.accept = async text => { d.settled.push(['accept', text]); if (acceptFails) throw new Error('closed') }
    d.dismiss = async () => { d.settled.push(['dismiss']) }
    return d
  }
  const tick = () => new Promise(ok => setImmediate(ok))
  const a = fake('beforeunload', ''); handlers[0](a)
  at = { label: 'step 2', step: { click: '#x', dialog: 'accept', promptText: 'Ada' } }
  const b = fake('prompt', 'Name?', { acceptFails: true }); handlers[0](b)
  at = { label: 'step 3', step: { click: '#y' } }
  const c = fake('confirm', 'Sure?', { typeThrows: true, messageThrows: true }); handlers[0](c)
  const throwingLog = []
  onDialogs({ on: (_, fn) => throwingLog.push(fn) }, () => { throw new Error('where') }, () => { throw new Error('log') })
  const d = fake('alert', 'hi'); throwingLog[0](d)
  await tick(); await tick()
  assert.deepEqual(a.settled, [['accept', undefined]])
  assert.deepEqual(b.settled, [['accept', 'Ada'], ['dismiss']], 'a failed accept falls back to dismiss')
  assert.deepEqual(c.settled, [['dismiss']])
  assert.deepEqual(d.settled, [['dismiss']], 'a throwing step lookup and log still settle')
  assert.deepEqual(lines, [
    '[dialog] beforeunload "" -> accepted (default) at load',
    '[dialog] prompt "Name?" -> accepted with the step\'s promptText (step) at step 2',
    '[dialog] dialog "" -> dismissed (default) at step 3',
  ])
})

test('steps errors name the step and its keys, never a typed value (promptText, a fill\'s value), nor JSON text', async () => {
  const project = stubProject()
  const secret = 'hunter2-s3cret'
  const cases = [
    [[{ dialog: 'accept', promptText: secret }], /step 1: "dialog" goes on an action[^\n]*\{"dialog", "promptText"\}/],
    [[{ click: '#a', fill: '#b', value: secret }], /step 1 must have exactly one of [^\n]*\{"click", "fill", "value"\}/],
    [[{ fill: '#a', value: secret }, { value: secret }], /step 2 must have exactly one of [^\n]*\{"value"\}/],
    [[{ click: '#a', dialog: secret }], /step 1: "dialog" must be "accept" or "dismiss"/],
  ]
  for (const [steps, message] of cases) {
    const file = join(dir('steps'), 's.json')
    writeFileSync(file, JSON.stringify(steps))
    const r = await run(['shot', 'http://127.0.0.1:9/', '--name', 'x', '--out', dir('out'), '--steps', file, '--project', project])
    assert.equal(r.code, 2, `${JSON.stringify(steps)}: ${r.out}`)
    assert.match(r.out, message, r.out)
    assert.ok(!r.out.includes(secret), `a typed value leaked: ${r.out}`)
  }
  const broken = join(dir('steps'), 'broken.json')
  writeFileSync(broken, `[{"fill":"#p","value":"${secret}"}] ${secret}`)
  const r = await run(['shot', 'http://127.0.0.1:9/', '--name', 'x', '--out', dir('out'), '--steps', broken, '--project', project])
  assert.equal(r.code, 2, r.out)
  assert.match(r.out, /can't read steps file .*: not valid JSON/, r.out)
  assert.ok(!r.out.includes(secret), `the JSON error quoted the file: ${r.out}`)
})

test('steps: an unknown key, or one its action doesn\'t take, is refused naming the step and the key; every documented shape passes', async () => {
  const project = stubProject()
  const cases = [
    [[{ click: '#del', dialgo: 'accept' }], /step 1: unknown key "dialgo" on a click step/],
    [[{ waitFor: '#a' }, { click: '#a', selector: '#b' }], /step 2: unknown key "selector" on a click step/],
    [[{ press: 'Enter', value: 'x' }], /step 1: unknown key "value" on a press step/],
    [[{ goto: '/a', 'evil\nkey': 1 }], /step 1: unknown key "evil key" on a goto step/],
  ]
  for (const [steps, message] of cases) {
    const file = join(dir('steps'), 's.json')
    writeFileSync(file, JSON.stringify(steps))
    const r = await run(['shot', 'http://127.0.0.1:9/', '--name', 'x', '--out', dir('out'), '--steps', file, '--project', project])
    assert.equal(r.code, 2, `${JSON.stringify(steps)}: ${r.out}`)
    assert.match(r.out, message, r.out)
  }
  const ok = join(dir('steps'), 'ok.json')
  writeFileSync(ok, JSON.stringify([
    { click: '#a' }, { fill: '#b', value: 'x' }, { press: 'Enter' }, { press: 'Tab', selector: '#c' }, { waitFor: '#d' }, { goto: '/e' },
    { click: '#a', dialog: 'accept', promptText: 'x' }, { fill: '#b', value: 'y', dialog: 'dismiss' }, { press: 'Enter', selector: '#c', dialog: 'accept' },
  ]))
  const r = await run(['shot', 'http://127.0.0.1:9/', '--name', 'x', '--out', dir('out'), '--steps', ok, '--project', project])
  assert.notEqual(r.code, 2, `a documented step shape was refused: ${r.out}`)
})

test('dialogs: a message ending in a URL query keeps its closing quote (redacted first, then quoted)', () => {
  const handlers = []
  const lines = []
  onDialogs({ on: (_, fn) => handlers.push(fn) }, () => ({ label: 'load' }), line => lines.push(line))
  handlers[0]({ type: () => 'alert', message: () => 'see https://h/p?t=s', accept: async () => {}, dismiss: async () => {} })
  assert.deepEqual(lines, ['[dialog] alert "see https://h/p?t=[masked]" -> dismissed (default) at load'])
  assert.equal(redact(lines[0]), lines[0], 'the finished line is stable under redact')
})

test('dialogs: popups the context opens are watched too, and no page gets two handlers', () => {
  const page = () => { const p = { handlers: [] }; p.on = (e, fn) => { assert.equal(e, 'dialog'); p.handlers.push(fn) }; return p }
  const ctx = { pageHandlers: [], on(e, fn) { assert.equal(e, 'page'); this.pageHandlers.push(fn) } }
  const first = page()
  const lines = []
  watchDialogs(ctx, first, () => ({ label: 'step 1' }), line => lines.push(line))
  assert.equal(ctx.pageHandlers.length, 1)
  ctx.pageHandlers[0](first) // Playwright also reports the first page as a new page
  const popup = page()
  ctx.pageHandlers[0](popup)
  assert.equal(first.handlers.length, 1, 'the first page got two handlers')
  assert.equal(popup.handlers.length, 1, 'the popup got no handler')
  const settled = []
  popup.handlers[0]({ type: () => 'confirm', message: () => 'From popup?', accept: async () => settled.push('accept'), dismiss: async () => settled.push('dismiss') })
  assert.deepEqual(settled, ['dismiss'])
  assert.deepEqual(lines, ['[dialog] confirm "From popup?" -> dismissed (default) at step 1'])
})

test('dialogs: the logged message is one line, control characters stripped, cut at 200 characters', () => {
  assert.equal(dialogMessage('Delete\u0007 item?\nIt goes\r\nfor good\u202e.'), 'Delete item? It goes for good .')
  const long = dialogMessage('x'.repeat(300))
  assert.equal(long, `${'x'.repeat(200)}…`)
  assert.equal(dialogMessage(undefined), '')
})

test('the host build\'s import check finds no bare package import in the script', () => {
  const build = readFileSync(join(repo, 'hosts', 'build.mjs'), 'utf8')
  const src = build.match(/function specifiers\(source\) \{[\s\S]*?\n\}\n/)
  assert.ok(src, 'hosts/build.mjs no longer has function specifiers(source)')
  const specifiers = new Function(`${src[0]}; return specifiers`)()
  assert.deepEqual(specifiers(readFileSync(SCRIPT, 'utf8')).bare, [])
  // the check bites: a bare import, static or dynamic, is caught
  assert.deepEqual(specifiers("import { chromium } from 'playwright-core'\n").bare, ['playwright-core'])
  assert.deepEqual(specifiers("const p = await import('playwright')\n").bare, ['playwright'])
})

// ---------- browser checks

const realPw = findPlaywright(join(tmp, 'no-project'))
const noBrowser = realPw.source ? false : `no Playwright found (project or cache at ${realPw.cache}); run capture.mjs install with JBIT_CAPTURE_CACHE set to enable the browser checks`
const pwEnv = {}
const browserRun = (args, opts) => run([...args, '--project', join(tmp, 'no-project')], opts)

const PAGE = (body, script = '') => `<!doctype html><html><head><meta charset="utf-8"><title>fixture</title>
<style>
  :root { color-scheme: light dark; }
  body { margin: 0; font: 16px sans-serif; background: #ffffff; color: #111111; }
  @media (prefers-color-scheme: dark) { body { background: #000000; color: #eeeeee; } }
  .box { height: 600px; padding: 20px; }
  #secret { background: #c00; color: #fff; padding: 8px; }
  #done { display: none; }
</style></head><body><div class="box">${body}</div><script>${script}</script></body></html>`

const routes = {
  '/': PAGE('<h1>Fixture</h1><p id="secret">4111 1111 1111 1111</p>', "console.log('fixture ready')"),
  '/steps': PAGE('<button id="go">Go</button><p id="done">Done</p>', "document.getElementById('go').onclick = () => { document.getElementById('done').style.display = 'block' }"),
  '/drawer': PAGE('<button id="open">Open</button><div id="drawer"></div>', "document.getElementById('open').onclick = () => document.getElementById('drawer').classList.add('open')")
    .replace('</style>', '#drawer { position: fixed; top: 0; left: 0; width: 300px; height: 100%; background: #c00; transform: translateX(-100%); transition: transform 1.5s linear; } #drawer.open { transform: none; }</style>'),
  '/flood': PAGE('<p>flood</p>', "for (let i = 0; i < 1500; i++) console.log(i + ' ' + 'x'.repeat(3000)); alert('after the flood'); console.error('late boom')"),
  '/errors': PAGE('<p>errors</p>', "for (let i = 0; i < 60; i++) console.error(i + ' ' + 'e'.repeat(200000)); throw new Error('p'.repeat(200000))"),
  '/alerts': PAGE('<p>alerts</p>', "for (let i = 0; i < 300; i++) alert('again ' + i)"),
  '/console-error': PAGE('<p>errs</p>', "console.error('boom from fixture')"),
  '/leak?token=sekret&x=1': PAGE('<img src="/missing.png?key=apikey123">'),
  '/page-error': PAGE('<p>throws</p>', "throw new Error('uncaught in fixture')"),
  '/popup': PAGE('<p id="asked">Popup</p>', "document.getElementById('asked').textContent = confirm('From popup?') ? 'yes' : 'no'"),
  '/dialogs': PAGE(`<button id="alert">Alert</button> <button id="long">Long</button>
<button id="delete">Delete</button> <button id="name">Name</button> <a id="leave" href="/steps">Leave</a> <button id="arm">Arm</button>
<p id="item">Item</p><p id="deleted" hidden>Deleted</p><p id="kept" hidden>Kept</p>
<button id="popup">Popup</button><p id="greeted" hidden>Hi there</p><p id="noname" hidden>No name</p><p id="othername" hidden>Other</p>`, `
const $ = id => document.getElementById(id)
$('alert').onclick = () => alert('Hello\\u0007 there\\nline two')
$('long').onclick = () => alert('y'.repeat(300))
$('delete').onclick = () => {
  $('deleted').hidden = $('kept').hidden = true
  if (confirm('Delete item?')) { $('item').remove(); $('deleted').hidden = false } else $('kept').hidden = false
}
$('name').onclick = () => {
  for (const id of ['greeted', 'noname', 'othername']) $(id).hidden = true
  const v = prompt('Your name?', 'anon')
  $(v === 'Ada' ? 'greeted' : v === null ? 'noname' : 'othername').hidden = false
}
$('popup').onclick = () => window.open('/popup', '_blank', 'popup')
$('arm').onclick = () => { window.onbeforeunload = e => { e.preventDefault(); e.returnValue = 'leave?' } }`),
}
let server
let base
before(async () => {
  server = createServer((req, res) => {
    const page = routes[req.url]
    res.writeHead(page ? 200 : 404, { 'content-type': page ? 'text/html' : 'text/plain' })
    res.end(page ?? 'not found')
  })
  await new Promise(ok => server.listen(0, '127.0.0.1', ok))
  base = `http://127.0.0.1:${server.address().port}`
})
after(() => server?.close())

const pngWidth = file => readFileSync(file).readUInt32BE(16)
const isPng = file => readFileSync(file).subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
let shots // the folder from the 2x2 capture, reused by the compare checks

test('capture: a local page at 2 widths x 2 themes, with PNGs and a console log', { skip: noBrowser }, async () => {
  shots = dir('shots')
  const r = await browserRun(['shot', `${base}/`, '--name', 'home', '--out', shots, '--widths', '390,1280', '--themes', 'light,dark'], { env: pwEnv })
  assert.equal(r.code, 0, r.out)
  assert.match(r.out, /4 of 4 screenshots taken/)
  for (const w of [390, 1280]) for (const t of ['light', 'dark']) {
    const f = join(shots, `home-${w}-${t}.png`)
    assert.ok(existsSync(f) && isPng(f), `${f} missing or not a PNG`)
    assert.equal(pngWidth(f), w)
  }
  const log = readFileSync(join(shots, 'home-console.txt'), 'utf8')
  assert.equal(log.match(/\[console\.log\] fixture ready/g)?.length, 4, log)
  for (const s of ['390px light', '390px dark', '1280px light', '1280px dark']) assert.ok(log.includes(s), `${s} not in log`)
})

test('capture: light and dark really differ (prefers-color-scheme)', { skip: noBrowser }, async () => {
  assert.ok(shots, 'the capture check did not run')
  const a = dir('light'), b = dir('dark')
  cpSync(join(shots, 'home-390-light.png'), join(a, 'x.png'))
  cpSync(join(shots, 'home-390-dark.png'), join(b, 'x.png'))
  const r = await browserRun(['compare', a, b], { env: pwEnv })
  assert.equal(r.code, 1, r.out)
  const m = r.out.match(/changed\s+x\.png: fraction ([\d.]+)/)
  assert.ok(m && Number(m[1]) > 0.5, r.out)
})

test('compare: identical folders pass and say unchanged; files in one folder are listed', { skip: noBrowser }, async () => {
  assert.ok(shots, 'the capture check did not run')
  const copy = dir('copy')
  cpSync(shots, copy, { recursive: true })
  rmSync(join(copy, 'home-1280-dark.png'))
  writeFileSync(join(copy, 'extra.png'), readFileSync(join(shots, 'home-390-light.png')))
  const r = await browserRun(['compare', shots, copy], { env: pwEnv })
  assert.equal(r.code, 1, r.out) // a before shot missing from after fails
  assert.equal(r.out.match(/^unchanged\s+home-\d+-\w+\.png: fraction 0\.000000/gm)?.length, 3, r.out)
  assert.match(r.out, /missing from after: home-1280-dark\.png/)
  assert.match(r.out, /only in after: +extra\.png/)
  const back = dir('back')
  cpSync(copy, back, { recursive: true })
  rmSync(join(back, 'extra.png'))
  const ok = await browserRun(['compare', back, copy], { env: pwEnv })
  assert.equal(ok.code, 0, ok.out) // only-in-after is informational
  assert.match(ok.out, /only in after: +extra\.png/)
})

test('compare: a change over the threshold fails, under it passes, and a size change counts as changed', { skip: noBrowser }, async () => {
  assert.ok(shots, 'the capture check did not run')
  const a = dir('a'), b = dir('b')
  cpSync(join(shots, 'home-390-light.png'), join(a, 'p.png'))
  cpSync(join(shots, 'home-390-dark.png'), join(b, 'p.png'))
  cpSync(join(shots, 'home-390-light.png'), join(a, 's.png'))
  cpSync(join(shots, 'home-1280-light.png'), join(b, 's.png'))
  const over = await browserRun(['--compare', a, b], { env: pwEnv })
  assert.equal(over.code, 1, over.out)
  assert.match(over.out, /FAILED: 2 of 2 image\(s\) changed more than the threshold 0\.001/)
  assert.match(over.out, /changed\s+s\.png: size 390x\d+ -> 1280x\d+, fraction 1/)
  rmSync(join(a, 's.png'))
  const under = await browserRun(['compare', a, b, '--threshold', '0.99'], { env: pwEnv })
  assert.equal(under.code, 0, under.out)
  assert.match(under.out, /^changed\s+p\.png: fraction/m)
})

test('capture: --compare checks the new shots against a before folder', { skip: noBrowser }, async () => {
  assert.ok(shots, 'the capture check did not run')
  const r = await browserRun(['shot', `${base}/`, '--name', 'home', '--out', dir('again'), '--widths', '390', '--themes', 'light', '--compare', shots], { env: pwEnv })
  assert.equal(r.code, 0, r.out)
  assert.match(r.out, /^unchanged\s+home-390-light\.png/m)
})

test('capture: steps, wait-for and mask reach a state and hide data', { skip: noBrowser }, async () => {
  const steps = join(dir('steps'), 'steps.json')
  writeFileSync(steps, JSON.stringify([{ click: '#go' }, { waitFor: '#done' }]))
  const out = dir('state')
  const r = await browserRun(['shot', `${base}/steps`, '--name', 'state', '--out', out, '--widths', '390', '--themes', 'light', '--steps', steps, '--wait-for', '#done'], { env: pwEnv })
  assert.equal(r.code, 0, r.out)
  assert.ok(existsSync(join(out, 'state-390-light.png')))
  const stuck = await browserRun(['shot', `${base}/`, '--name', 'stuck', '--out', dir('stuck'), '--widths', '390', '--themes', 'light', '--wait-for', '#never', '--timeout', '500'], { env: pwEnv })
  assert.equal(stuck.code, 1, stuck.out)
  assert.match(stuck.out, /couldn't reach the state/)
  const plain = dir('plain'), masked = dir('masked')
  for (const [o, extra] of [[plain, []], [masked, ['--mask', '#secret']]]) {
    const m = await browserRun(['shot', `${base}/`, '--name', 'm', '--out', o, '--widths', '390', '--themes', 'light', ...extra], { env: pwEnv })
    assert.equal(m.code, 0, m.out)
  }
  const c = await browserRun(['compare', plain, masked], { env: pwEnv })
  assert.match(c.out, /^changed\s+m-390-light\.png/m, 'the mask changed nothing')
})

test('failures are loud: HTTP 404 and a network error fail the load, with a non-zero exit', { skip: noBrowser }, async () => {
  const out = dir('fail')
  const r = await browserRun(['shot', `${base}/missing`, '--name', 'gone', '--out', out, '--widths', '390', '--themes', 'light'], { env: pwEnv })
  assert.equal(r.code, 1, r.out)
  assert.match(r.out, /page failed to load: HTTP 404/)
  assert.match(readFileSync(join(out, 'gone-console.txt'), 'utf8'), /\[load failed\] HTTP 404/)
  assert.ok(!existsSync(join(out, 'gone-390-light.png')))
  const closed = createServer()
  await new Promise(ok => closed.listen(0, '127.0.0.1', ok))
  const port = closed.address().port
  await new Promise(ok => closed.close(ok))
  const net = await browserRun(['shot', `http://127.0.0.1:${port}/`, '--name', 'down', '--out', dir('down'), '--widths', '390', '--themes', 'light'], { env: pwEnv })
  assert.equal(net.code, 1, net.out)
  assert.match(net.out, /page failed to load: .*ERR_CONNECTION_REFUSED/)
})

test('failures are loud: a console error or page error exits non-zero and is logged', { skip: noBrowser }, async () => {
  const out = dir('errs')
  const r = await browserRun(['shot', `${base}/console-error`, '--name', 'ce', '--out', out, '--widths', '390', '--themes', 'light'], { env: pwEnv })
  assert.equal(r.code, 1, r.out)
  assert.match(r.out, /console error: boom from fixture/)
  assert.match(readFileSync(join(out, 'ce-console.txt'), 'utf8'), /\[console\.error\] boom from fixture/)
  assert.ok(existsSync(join(out, 'ce-390-light.png')), 'the shot is still taken')
  const p = await browserRun(['shot', `${base}/page-error`, '--name', 'pe', '--out', out, '--widths', '390', '--themes', 'light'], { env: pwEnv })
  assert.equal(p.code, 1, p.out)
  assert.match(p.out, /page error: uncaught in fixture/)
  assert.match(readFileSync(join(out, 'pe-console.txt'), 'utf8'), /\[pageerror\] uncaught in fixture/)
})

test('a bad mask selector is a per-shot problem: console log still written, exit 1, no stack', { skip: noBrowser }, async () => {
  const out = dir('badmask')
  const r = await browserRun(['shot', `${base}/`, '--name', 'bm', '--out', out, '--widths', '390', '--themes', 'light,dark', '--mask', '[[[', '--timeout', '2000'], { env: pwEnv })
  assert.equal(r.code, 1, r.out)
  assert.match(r.out, /390 light: shot failed:/)
  assert.match(r.out, /390 dark: shot failed:/)
  assert.doesNotMatch(r.out, /^\s+at /m, 'a stack trace')
  assert.ok(existsSync(join(out, 'bm-console.txt')))
})

test('the console log hides credentials and query values in URLs', { skip: noBrowser }, async () => {
  const out = dir('leak')
  const url = base.replace('http://', 'http://alice:hunter2@') + '/leak?token=sekret&x=1'
  const r = await browserRun(['shot', url, '--name', 'lk', '--out', out, '--widths', '390', '--themes', 'light'], { env: pwEnv })
  const log = readFileSync(join(out, 'lk-console.txt'), 'utf8')
  for (const text of [log, r.out]) {
    assert.doesNotMatch(text, /hunter2|alice|sekret|apikey123/, text)
  }
  assert.match(log, /token=\[masked\]/)
  assert.match(log, /\[http 404\][^\n]*missing\.png\?key=\[masked\]/)
})

test('a file URL is captured', { skip: noBrowser }, async () => {
  const page = join(dir('file'), 'page.html')
  writeFileSync(page, routes['/'])
  const out = dir('fileout')
  const r = await browserRun(['shot', pathToFileURL(page).href, '--name', 'f', '--out', out, '--widths', '390', '--themes', 'dark'], { env: pwEnv })
  assert.equal(r.code, 0, r.out)
  assert.ok(existsSync(join(out, 'f-390-dark.png')))
})

const dialogLines = log => log.split('\n').filter(l => l.startsWith('[dialog]'))

test('dialogs: with no step option every dialog is logged and settled the default way (confirm dismissed, beforeunload accepted)', { skip: noBrowser }, async () => {
  const steps = join(dir('steps'), 'steps.json')
  writeFileSync(steps, JSON.stringify([
    { click: '#alert' }, { click: '#long' }, { click: '#delete' }, { waitFor: '#kept' }, { click: '#name' }, { waitFor: '#noname' },
    { click: '#arm' }, { click: '#leave' }, { waitFor: '#go' },
  ]))
  const out = dir('dialogs')
  const r = await browserRun(['shot', `${base}/dialogs`, '--name', 'dlg', '--out', out, '--widths', '390', '--themes', 'light', '--steps', steps, '--timeout', '5000'], { env: pwEnv })
  assert.equal(r.code, 0, r.out)
  const lines = dialogLines(readFileSync(join(out, 'dlg-console.txt'), 'utf8'))
  assert.deepEqual(lines, [
    '[dialog] alert "Hello there line two" -> dismissed (default) at step 1',
    `[dialog] alert "${'y'.repeat(200)}…" -> dismissed (default) at step 2`,
    '[dialog] confirm "Delete item?" -> dismissed (default) at step 3',
    '[dialog] prompt "Your name?" -> dismissed (default) at step 5',
    `[dialog] beforeunload ${lines[4]?.match(/^\[dialog\] beforeunload (".*?") ->/)?.[1] ?? '""'} -> accepted (default) at step 8`,
  ], lines.join('\n'))
  assert.match(r.out, /390 light \[dialog\] confirm "Delete item\?" -> dismissed \(default\) at step 3/, 'the dialog line is not in the output')
})

test('dialogs: a step\'s "dialog": "accept" takes the confirm-then-act path and lands its promptText; the next step is back to the default', { skip: noBrowser }, async () => {
  const steps = join(dir('steps'), 'steps.json')
  writeFileSync(steps, JSON.stringify([
    { click: '#delete', dialog: 'accept' }, { waitFor: '#deleted' },
    { click: '#name', dialog: 'accept', promptText: 'Ada' }, { waitFor: '#greeted' },
    { click: '#name' }, { waitFor: '#noname' },
    { click: '#alert', dialog: 'dismiss' },
  ]))
  const out = dir('accept')
  const r = await browserRun(['shot', `${base}/dialogs`, '--name', 'acc', '--out', out, '--widths', '390', '--themes', 'light', '--steps', steps, '--timeout', '5000'], { env: pwEnv })
  assert.equal(r.code, 0, r.out)
  const log = readFileSync(join(out, 'acc-console.txt'), 'utf8')
  assert.deepEqual(dialogLines(log), [
    '[dialog] confirm "Delete item?" -> accepted (step) at step 1',
    '[dialog] prompt "Your name?" -> accepted with the step\'s promptText (step) at step 3',
    '[dialog] prompt "Your name?" -> dismissed (default) at step 5',
    '[dialog] alert "Hello there line two" -> dismissed (step) at step 7',
  ], log)
  for (const [where, text] of [['console file', log], ['stdout and stderr', r.out]]) assert.ok(!text.includes('Ada'), `the promptText is in the ${where}: ${text}`)
})

test('dialogs: a confirm in a popup the capture opened is logged and settled the default way', { skip: noBrowser }, async () => {
  const steps = join(dir('steps'), 'steps.json')
  writeFileSync(steps, JSON.stringify([{ click: '#popup' }, { click: '#alert' }]))
  const out = dir('popup')
  const r = await browserRun(['shot', `${base}/dialogs`, '--name', 'pop', '--out', out, '--widths', '390', '--themes', 'light', '--steps', steps, '--timeout', '5000'], { env: pwEnv })
  assert.equal(r.code, 0, r.out)
  const lines = dialogLines(readFileSync(join(out, 'pop-console.txt'), 'utf8'))
  assert.ok(lines.some(l => /^\[dialog\] confirm "From popup\?" -> dismissed \(default\) at step [12]$/.test(l)), lines.join('\n'))
  assert.ok(lines.includes('[dialog] alert "Hello there line two" -> dismissed (default) at step 2'), lines.join('\n'))
})

// ---------- record

const stepsFile = steps => { const f = join(dir('steps'), 's.json'); writeFileSync(f, JSON.stringify(steps)); return f }
const OPEN = [{ click: '#open' }]

/** The Duration element of a WebM's Segment Info, in timecode units (ms at the default scale), or null. */
function webmDuration(file) {
  const b = readFileSync(file)
  const i = b.indexOf(Buffer.from([0x44, 0x89]))
  if (i < 0) return null
  const size = b[i + 2] & 0x7f
  return size === 8 ? b.readDoubleBE(i + 3) : size === 4 ? b.readFloatBE(i + 3) : null
}

test('record: --name with /, \\ or .. is refused before any browser starts', async () => {
  const project = stubProject()
  for (const name of ['a/b', 'a\\b', '..', 'a..b', '../x']) {
    const out = join(tmp, `named-${++n}`)
    const r = await run(['record', 'http://127.0.0.1:9/', '--name', name, '--out', out, '--steps', stepsFile(OPEN), '--project', project])
    assert.equal(r.code, 2, `${name}: ${r.out}`)
    assert.match(r.out, /--name/, name)
    assert.ok(!existsSync(out), `${name}: ${out} was created`)
  }
  assert.ok(!existsSync(join(project, 'node_modules', 'playwright-core', 'launched.txt')), 'a browser was launched')
})

test('record: --out outside the project and the temp folder is refused before any browser starts, a link out of it too', async () => {
  const project = stubProject()
  const outside = join(homedir(), `.jbit-record-refused-${process.pid}`)
  const link = join(dir('link'), 'home')
  symlinkSync(homedir(), link)
  for (const out of [outside, join(link, `jbit-record-refused-${process.pid}`), '/']) {
    const r = await run(['record', 'http://127.0.0.1:9/', '--name', 'x', '--out', out, '--steps', stepsFile(OPEN), '--project', project])
    assert.equal(r.code, 2, `${out}: ${r.out}`)
    assert.match(r.out, /--out .* is outside the project and the temp folder/, out)
  }
  assert.ok(!existsSync(outside), `${outside} was created`)
  assert.ok(!existsSync(join(project, 'node_modules', 'playwright-core', 'launched.txt')), 'a browser was launched')
  // the check doesn't refuse everything: an --out inside the project or the temp folder gets past it to the browser
  for (const out of [join(project, 'evidence'), join(tmp, `allowed-${++n}`)]) {
    const r = await run(['record', 'http://127.0.0.1:9/', '--name', 'x', '--out', out, '--steps', stepsFile(OPEN), '--project', project], { cwd: project })
    assert.notEqual(r.code, 2, `${out}: ${r.out}`)
  }
  assert.ok(existsSync(join(project, 'node_modules', 'playwright-core', 'launched.txt')), 'an allowed --out never reached the browser')
})

test('record: needs --steps, and checks --frames and --hold, before any browser', async () => {
  const project = stubProject()
  for (const extra of [[], ['--steps', stepsFile(OPEN), '--frames', 'soon'], ['--steps', stepsFile(OPEN), '--hold', '-1'], ['--steps', stepsFile(OPEN), '--frames', '40000']]) {
    const r = await run(['record', 'http://127.0.0.1:9/', '--name', 'x', '--out', join(tmp, `o-${++n}`), ...extra, '--project', project])
    assert.equal(r.code, 2, `${extra.join(' ')}: ${r.out}`)
  }
  assert.ok(!existsSync(join(project, 'node_modules', 'playwright-core', 'launched.txt')), 'a browser was launched')
})

test('record: a project Playwright without ffmpeg names ffmpeg and npx playwright install ffmpeg, and writes nothing', async () => {
  const project = dir('project')
  const root = join(project, 'node_modules', 'playwright-core')
  mkdirSync(root, { recursive: true })
  writeFileSync(join(root, 'package.json'), JSON.stringify({ name: 'playwright-core', version: '0.0.0-stub', main: 'index.js' }))
  writeFileSync(join(root, 'index.js'), `module.exports = { chromium: { async launch() { return {
  async newContext() { return { on() {}, async close() {}, async newPage() { throw new Error("browserContext.newPage: Executable doesn't exist at /x/ffmpeg-1013/ffmpeg-linux") } } },
  async close() {} } } } }\n`)
  const out = join(project, 'evidence')
  const r = await run(['record', 'http://127.0.0.1:9/', '--name', 'drawer', '--out', out, '--steps', stepsFile(OPEN), '--widths', '390', '--themes', 'light', '--project', project], { cwd: project })
  assert.equal(r.code, 4, r.out)
  assert.match(r.out, /ffmpeg/)
  assert.match(r.out, /npx playwright install ffmpeg/)
  assert.ok(!existsSync(out) || readdirSync(out).length === 0, `files were left in ${out}: ${existsSync(out) && readdirSync(out)}`)
})

test('record: a drawer sliding in gives a playable webm and a console log', { skip: noBrowser }, async () => {
  const out = dir('rec')
  const r = await browserRun(['record', `${base}/drawer`, '--steps', stepsFile(OPEN), '--name', 'drawer', '--out', out, '--widths', '390', '--themes', 'light'], { env: pwEnv })
  assert.equal(r.code, 0, r.out)
  const video = join(out, 'drawer-390-light.webm')
  assert.ok(existsSync(video), r.out)
  const bytes = readFileSync(video)
  assert.ok(bytes.length > 1000, `${video} is ${bytes.length} bytes`)
  assert.ok(bytes.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3])), 'not an EBML (WebM) file')
  assert.ok(webmDuration(video) > 0, `duration ${webmDuration(video)}`)
  assert.match(readFileSync(join(out, 'drawer-console.txt'), 'utf8'), /== drawer 390px light/)
  // the default stills that fall inside the recording (steps + 1000 ms hold): 0, 250, 500 and 1000 ms
  for (const ms of [0, 250, 500, 1000]) assert.ok(isPng(join(out, 'frames', `drawer-390-light-${ms}ms.png`)), `${ms}ms still missing`)
  assert.deepEqual(readdirSync(out).filter(f => f.endsWith('.webm')), ['drawer-390-light.webm'], 'stray videos left')
})

test('record: a still per --frames time, with animations running (mid-transition differs from first and last)', { skip: noBrowser }, async () => {
  const out = dir('rec')
  const r = await browserRun(['record', `${base}/drawer`, '--steps', stepsFile(OPEN), '--name', 'drawer', '--out', out, '--widths', '390', '--themes', 'light', '--frames', '0,750,2500'], { env: pwEnv })
  assert.equal(r.code, 0, r.out)
  const frame = ms => join(out, 'frames', `drawer-390-light-${ms}ms.png`)
  for (const ms of [0, 750, 2500]) assert.ok(isPng(frame(ms)) && pngWidth(frame(ms)) === 390, `${ms}ms still missing`)
  const differ = async (a, b) => {
    const [x, y] = [dir('a'), dir('b')]
    cpSync(frame(a), join(x, 'f.png'))
    cpSync(frame(b), join(y, 'f.png'))
    const c = await browserRun(['compare', x, y, '--threshold', '0.01'], { env: pwEnv })
    return c.code === 1 && /changed/.test(c.out)
  }
  assert.ok(await differ(0, 750), 'the 750ms still matches the first: the drawer did not move')
  assert.ok(await differ(750, 2500), 'the 750ms still matches the last: animations were not running')
  assert.ok(await differ(0, 2500), 'the first and last stills match')
})

test('record: a console or page error exits 1 and is named in the console file', { skip: noBrowser }, async () => {
  const out = dir('rec-errs')
  const steps = stepsFile([{ waitFor: 'p' }])
  const r = await browserRun(['record', `${base}/console-error`, '--steps', steps, '--name', 'ce', '--out', out, '--widths', '390', '--themes', 'light', '--hold', '200'], { env: pwEnv })
  assert.equal(r.code, 1, r.out)
  assert.match(r.out, /console error: boom from fixture/)
  assert.match(readFileSync(join(out, 'ce-console.txt'), 'utf8'), /\[console\.error\] boom from fixture/)
  const p = await browserRun(['record', `${base}/page-error`, '--steps', steps, '--name', 'pe', '--out', out, '--widths', '390', '--themes', 'light', '--hold', '200'], { env: pwEnv })
  assert.equal(p.code, 1, p.out)
  assert.match(p.out, /page error: uncaught in fixture/)
  assert.match(readFileSync(join(out, 'pe-console.txt'), 'utf8'), /\[pageerror\] uncaught in fixture/)
})

const noCacheBrowser = noBrowser || (realPw.source !== 'cache' ? 'the ffmpeg-less copy is made from the JBIT cache, and this Playwright is the project\'s' : false)
test('record: the JBIT cache without ffmpeg names ffmpeg and the script\'s install, and leaves no partial files', { skip: noCacheBrowser }, async () => {
  const cache = dir('cache-no-ffmpeg')
  cpSync(join(dirname(realPw.browsers), 'lib'), join(cache, 'lib'), { recursive: true })
  mkdirSync(join(cache, 'browsers'))
  for (const b of readdirSync(realPw.browsers)) if (!b.startsWith('ffmpeg')) symlinkSync(join(realPw.browsers, b), join(cache, 'browsers', b))
  const out = dir('rec-noff')
  const r = await browserRun(['record', `${base}/drawer`, '--steps', stepsFile(OPEN), '--name', 'drawer', '--out', out, '--widths', '390', '--themes', 'light'], { env: { ...pwEnv, JBIT_CAPTURE_CACHE: cache } })
  assert.equal(r.code, 4, r.out)
  assert.match(r.out, /ffmpeg/)
  assert.ok(r.out.includes(`${SCRIPT}' install`), r.out)
  assert.deepEqual(readdirSync(out), [], 'partial files were left')
})

test('record: no --name or no --out is a usage refusal before any browser starts', async () => {
  const project = stubProject()
  const out = join(tmp, `missing-${++n}`)
  const noName = await run(['record', 'http://127.0.0.1:9/', '--out', out, '--steps', stepsFile(OPEN), '--project', project])
  assert.equal(noName.code, 2, noName.out)
  assert.match(noName.out, /--name is required/)
  assert.doesNotMatch(noName.out, /TypeError/)
  const noOut = await run(['record', 'http://127.0.0.1:9/', '--name', 'x', '--steps', stepsFile(OPEN), '--project', project])
  assert.equal(noOut.code, 2, noOut.out)
  assert.match(noOut.out, /--out <dir> is required/)
  assert.doesNotMatch(noOut.out, /TypeError/)
  assert.ok(!existsSync(out), `${out} was created`)
  assert.ok(!existsSync(join(project, 'node_modules', 'playwright-core', 'launched.txt')), 'a browser was launched')
})

test('record: an --out under a dangling link is refused cleanly and nothing is created', async () => {
  const project = stubProject()
  const target = join(tmp, `dangling-target-${++n}`)
  const link = join(dir('link'), 'gone')
  symlinkSync(target, link)
  const r = await run(['record', 'http://127.0.0.1:9/', '--name', 'x', '--out', join(link, 'sub'), '--steps', stepsFile(OPEN), '--project', project])
  assert.equal(r.code, 2, r.out)
  assert.match(r.out, /--out .* goes through a link that doesn't resolve; refused/)
  assert.doesNotMatch(r.out, /TypeError/)
  assert.ok(!existsSync(target), `${target} was created`)
  assert.ok(!existsSync(join(project, 'node_modules', 'playwright-core', 'launched.txt')), 'a browser was launched')
})

test('record: --out set to the project root itself is allowed', async () => {
  const project = realpathSync(stubProject())
  // with the project as the only allowed root, the root itself passes and a sibling doesn't
  assert.equal(checkRecordOutput('x', project, { cwd: project, temps: [] }), project)
  assert.throws(() => checkRecordOutput('x', `${project}-sibling`, { cwd: project, temps: [] }), /outside the project/)
  const r = await run(['record', 'http://127.0.0.1:9/', '--name', 'x', '--out', project, '--steps', stepsFile(OPEN), '--project', project], { cwd: project })
  assert.notEqual(r.code, 2, r.out)
  assert.ok(existsSync(join(project, 'node_modules', 'playwright-core', 'launched.txt')), 'the project root as --out never reached the browser')
})

test('record: a TMPDIR that doesn\'t exist is no allowed root: an --out under it is refused before any browser starts', async () => {
  const project = stubProject()
  // outside /tmp and the project, so only a missing TMPDIR counted as a root would let it through
  const missing = join(homedir(), `.jbit-missing-tmpdir-${process.pid}-${++n}`)
  const out = join(missing, 'out')
  const r = await run(['record', 'http://127.0.0.1:9/', '--name', 'x', '--out', out, '--steps', stepsFile(OPEN), '--project', project], { cwd: project, env: { TMPDIR: missing, TMP: missing, TEMP: missing } })
  assert.equal(r.code, 2, r.out)
  assert.match(r.out, /--out .* is outside the project and the temp folder/)
  assert.ok(!existsSync(missing), `${missing} was created`)
  assert.ok(!existsSync(join(project, 'node_modules', 'playwright-core', 'launched.txt')), 'a browser was launched')
})

// ---------- record: review fixes

const refusedOut = (out, opts) => assert.throws(() => checkRecordOutput('x', out, opts), err => err.code === 2 && /outside the project and the temp folder/.test(err.message), `${out} was allowed`)

test('record --out roots: outside git, the current folder counts unless it is / or the home folder', () => {
  const plain = realpathSync(dir('plain'))
  assert.equal(checkRecordOutput('x', join(plain, 'ev'), { cwd: plain, temps: [] }), join(plain, 'ev'))
  refusedOut('/etc/jbit-record-x', { cwd: '/', temps: [] })
  const home = realpathSync(dir('home'))
  refusedOut(join(home, 'ev'), { cwd: home, home, temps: [] })
  // inside git, the git top level counts, from any folder below it
  const repoDir = realpathSync(dir('repo'))
  mkdirSync(join(repoDir, '.git'))
  mkdirSync(join(repoDir, 'app', 'src'), { recursive: true })
  assert.equal(checkRecordOutput('x', join(repoDir, 'docs', 'evidence'), { cwd: join(repoDir, 'app', 'src'), temps: [] }), join(repoDir, 'docs', 'evidence'))
})

test('record --out roots: --project / does not widen them; it only picks the Playwright', async () => {
  const cwd = dir('cwd')
  const out = join(homedir(), `.jbit-record-refused-${process.pid}`)
  const r = await run(['record', 'http://127.0.0.1:9/', '--name', 'x', '--out', out, '--steps', stepsFile(OPEN), '--project', '/'], { cwd })
  assert.equal(r.code, 2, r.out)
  assert.match(r.out, /outside the project and the temp folder/)
  assert.ok(!existsSync(out), `${out} was created`)
})

test('record --out in the temp folder: only below a private first folder (a real folder, mine, writable only by me)', () => {
  const temp = realpathSync(dir('temp'))
  const opts = { cwd: '/', temps: [temp], platform: 'linux' }
  const sub = (name, mode) => { const d = join(temp, name); mkdirSync(d); chmodSync(d, mode); return d }
  const mine = sub('mine', 0o700)
  assert.equal(checkRecordOutput('x', join(mine, 'fix', 'before'), opts), join(mine, 'fix', 'before'))
  refusedOut(join(sub('world', 0o777), 'x'), opts)
  refusedOut(join(sub('group', 0o770), 'x'), opts)
  refusedOut(join(mine, 'x'), { ...opts, owned: () => false })
  refusedOut(join(temp, 'missing', 'x'), opts)
  refusedOut(temp, opts)
  writeFileSync(join(temp, 'file'), '')
  refusedOut(join(temp, 'file', 'x'), opts)
  assert.equal(trustedTemp(join(mine, 'x'), temp, { platform: 'win32', owned: () => false }), true, 'win32 skips owner and mode')
})

test('record: an output file or the frames folder that is a link is refused before any browser, and the link target is untouched', async () => {
  const project = stubProject()
  const victim = join(dir('victim'), 'v.txt')
  writeFileSync(victim, 'keep me\n')
  const victimDir = dir('victim-dir')
  const cases = {
    'drawer-console.txt': victim,
    'drawer-390-light.webm': victim,
    'frames': victimDir,
    'frames/drawer-390-light-0ms.png': victim,
  }
  for (const [name, target] of Object.entries(cases)) {
    const out = dir('out-links')
    mkdirSync(dirname(join(out, name)), { recursive: true })
    symlinkSync(target, join(out, name))
    const r = await run(['record', 'http://127.0.0.1:9/', '--name', 'drawer', '--out', out, '--steps', stepsFile(OPEN), '--widths', '390', '--themes', 'light', '--frames', '0', '--project', project])
    assert.equal(r.code, 2, `${name}: ${r.out}`)
    assert.match(r.out, /is not a (regular file|real folder) \(a link\?\); refused/, name)
    assert.equal(readFileSync(victim, 'utf8'), 'keep me\n', name)
    assert.deepEqual(readdirSync(victimDir), [], name)
  }
  assert.ok(!existsSync(join(project, 'node_modules', 'playwright-core', 'launched.txt')), 'a browser was launched')
})

test('record: an existing regular console file is replaced, not appended to or refused', async () => {
  const project = stubProject()
  const out = dir('out-regular')
  writeFileSync(join(out, 'drawer-console.txt'), 'old run\n')
  const r = await run(['record', 'http://127.0.0.1:9/', '--name', 'drawer', '--out', out, '--steps', stepsFile(OPEN), '--widths', '390', '--themes', 'light', '--project', project])
  assert.notEqual(r.code, 2, r.out)
  const log = readFileSync(join(out, 'drawer-console.txt'), 'utf8')
  assert.doesNotMatch(log, /old run/)
  assert.match(log, /== drawer 390px light/)
  assert.ok(lstatSync(join(out, 'drawer-console.txt')).isFile())
})

test('record: more than 50 --frames times, or more than 8 widths x themes, is refused; duplicates count once', async () => {
  const project = stubProject()
  const go = extra => run(['record', 'http://127.0.0.1:9/', '--name', 'x', '--out', join(tmp, `lim-${++n}`), '--steps', stepsFile(OPEN), ...extra, '--project', project])
  const times = k => Array.from({ length: k }, (_, i) => i * 10).join(',')
  let r = await go(['--frames', times(51)])
  assert.equal(r.code, 2, r.out)
  assert.match(r.out, /--frames has 51 times; keep it to 50/)
  r = await go(['--widths', '300,400,500,600,700', '--themes', 'light,dark'])
  assert.equal(r.code, 2, r.out)
  assert.match(r.out, /10 recordings; keep it to 8/)
  assert.ok(!existsSync(join(project, 'node_modules', 'playwright-core', 'launched.txt')), 'a browser was launched')
  r = await go(['--frames', times(50), '--widths', Array(9).fill('390').join(','), '--themes', Array(9).fill('light').join(',')])
  assert.notEqual(r.code, 2, `50 times and duplicate widths and themes were refused: ${r.out}`)
})

test('record: a missing-ffmpeg error from newContext is treated as from newPage: exit 4, nothing written', async () => {
  const project = dir('project')
  const root = join(project, 'node_modules', 'playwright-core')
  mkdirSync(root, { recursive: true })
  writeFileSync(join(root, 'package.json'), JSON.stringify({ name: 'playwright-core', version: '0.0.0-stub', main: 'index.js' }))
  writeFileSync(join(root, 'index.js'), `module.exports = { chromium: { async launch() { return {
  async newContext() { throw new Error("browser.newContext: Executable doesn't exist at /x/ffmpeg-1013/ffmpeg-linux") },
  async close() {} } } } }\n`)
  const out = join(project, 'evidence')
  const r = await run(['record', 'http://127.0.0.1:9/', '--name', 'drawer', '--out', out, '--steps', stepsFile(OPEN), '--widths', '390', '--themes', 'light', '--project', project], { cwd: project })
  assert.equal(r.code, 4, r.out)
  assert.match(r.out, /npx playwright install ffmpeg/)
  assert.ok(!existsSync(out) || readdirSync(out).length === 0, `files were left in ${out}`)
})

test('record: an earlier run\'s video and stills go first; a load failure leaves neither, nor an empty frames folder', { skip: noBrowser }, async () => {
  const out = dir('stale')
  const go = (path, frames) => browserRun(['record', `${base}${path}`, '--steps', stepsFile(OPEN), '--name', 'drawer', '--out', out, '--widths', '390', '--themes', 'light', '--frames', frames, '--hold', '0'], { env: pwEnv })
  let r = await go('/drawer', '0,300')
  assert.equal(r.code, 0, r.out)
  assert.deepEqual(readdirSync(join(out, 'frames')).sort(), ['drawer-390-light-0ms.png', 'drawer-390-light-300ms.png'])
  r = await go('/missing', '0')
  assert.equal(r.code, 1, r.out)
  assert.ok(!existsSync(join(out, 'drawer-390-light.webm')), 'the earlier run\'s video was left')
  assert.ok(!existsSync(join(out, 'frames')), `frames left: ${existsSync(join(out, 'frames')) && readdirSync(join(out, 'frames'))}`)
  r = await go('/drawer', '0')
  assert.equal(r.code, 0, r.out)
  writeFileSync(join(out, 'frames', 'other-390-light-300ms.png'), '')
  r = await go('/drawer', '100')
  assert.equal(r.code, 0, r.out)
  assert.deepEqual(readdirSync(join(out, 'frames')).sort(), ['drawer-390-light-100ms.png', 'other-390-light-300ms.png'], 'stills mixed with an earlier run\'s, or another name\'s were removed')
})

test('record: no still after the stop, and a waiting still does not hold the recording open past --hold', { skip: noBrowser }, async () => {
  const out = dir('stop')
  const r = await browserRun(['record', `${base}/drawer`, '--steps', stepsFile(OPEN), '--name', 'drawer', '--out', out, '--widths', '390', '--themes', 'light', '--hold', '0'], { env: pwEnv })
  assert.equal(r.code, 0, r.out)
  // default stills: only 0 ms falls inside a recording that stops right after the click
  assert.deepEqual(readdirSync(join(out, 'frames')), ['drawer-390-light-0ms.png'])
  const ms = webmDuration(join(out, 'drawer-390-light.webm'))
  assert.ok(ms > 0 && ms < 1500, `the recording ran ${ms} ms: the 2000 ms still held it open`)
})

test('record: a --frames time past the cap is not taken, fails the run and is named', { skip: noBrowser }, async () => {
  const out = dir('cap')
  const r = await browserRun(['record', `${base}/drawer`, '--steps', stepsFile(OPEN), '--name', 'drawer', '--out', out, '--widths', '390', '--themes', 'light', '--frames', '0,3000'], { env: { ...pwEnv, JBIT_CAPTURE_RECORD_CAP_MS: '1500' } })
  assert.equal(r.code, 1, r.out)
  assert.match(r.out, /still at 3000ms not taken: past the 1\.5 s recording cap/)
  assert.match(readFileSync(join(out, 'drawer-console.txt'), 'utf8'), /\[frame\] 3000ms not taken/)
  assert.deepEqual(readdirSync(join(out, 'frames')), ['drawer-390-light-0ms.png'])
  const ms = webmDuration(join(out, 'drawer-390-light.webm'))
  assert.ok(ms > 0 && ms < 2500, `the recording ran ${ms} ms, past the 1.5 s cap`)
})

// ---------- record: second security review

test('record --out in the temp folder: the first folder must be closed to group and others (750 and 755 are refused)', () => {
  const temp = realpathSync(dir('temp'))
  const opts = { cwd: '/', temps: [temp], platform: 'linux' }
  for (const mode of [0o750, 0o755, 0o705, 0o740]) {
    const d = join(temp, `m${mode.toString(8)}`)
    mkdirSync(d)
    chmodSync(d, mode)
    refusedOut(join(d, '.ssh'), opts)
  }
  const mine = join(temp, 'mine')
  mkdirSync(mine)
  chmodSync(mine, 0o700)
  assert.equal(checkRecordOutput('x', join(mine, 'ev'), opts), join(mine, 'ev'))
})

test('record --out roots: a non-git current folder others may write to (/tmp, /var/tmp, /dev/shm) is no root', () => {
  for (const mode of [0o777, 0o1777, 0o775, 0o757]) {
    const shared = realpathSync(dir('shared'))
    chmodSync(shared, mode)
    refusedOut(join(shared, 'evil'), { cwd: shared, temps: [], platform: 'linux' })
  }
  // the private-temp rule still lets the scratchpad through from such a folder
  const temp = realpathSync(dir('temp'))
  const mine = join(temp, 'mine')
  mkdirSync(mine)
  chmodSync(mine, 0o700)
  const shared = realpathSync(dir('shared'))
  chmodSync(shared, 0o1777)
  assert.equal(checkRecordOutput('x', join(mine, 'ev'), { cwd: shared, temps: [temp], platform: 'linux' }), join(mine, 'ev'))
  // a folder only I may write to still counts
  const own = realpathSync(dir('own'))
  chmodSync(own, 0o755)
  assert.equal(checkRecordOutput('x', join(own, 'ev'), { cwd: own, temps: [], platform: 'linux' }), join(own, 'ev'))
})

test('record --out roots: a git top level that is the home folder (dotfiles) or / is no root', () => {
  const home = realpathSync(dir('home'))
  mkdirSync(join(home, '.git'))
  mkdirSync(join(home, 'code'))
  refusedOut(join(home, '.ssh'), { cwd: join(home, 'code'), home, temps: [] })
  refusedOut(join(home, '.ssh'), { cwd: home, home, temps: [] })
  const plain = realpathSync(dir('plain'))
  refusedOut('/etc/jbit-x', { cwd: plain, temps: [], findTop: () => '/' })
  // a real repo below home still counts
  const repoDir = join(home, 'code', 'app')
  mkdirSync(join(repoDir, '.git'), { recursive: true })
  assert.equal(checkRecordOutput('x', join(repoDir, 'ev'), { cwd: repoDir, home, temps: [] }), join(repoDir, 'ev'))
})

test('console log: lines cut at 2000 characters, 1000 lines kept then one truncated line; dialog lines keep their own room', () => {
  const log = boundedLog()
  log.push('== run 390px light')
  for (let i = 0; i < 1500; i++) log.push(`[console.log] ${i} ${'x'.repeat(3000)}`)
  log.push('[dialog] alert "after the flood" -> dismissed (default) at load')
  const lines = log.join('\n').split('\n')
  assert.ok(lines.every(l => l.length <= 2100), `a line of ${Math.max(...lines.map(l => l.length))} characters`)
  assert.equal(lines.filter(l => l.startsWith('[console.log]')).length, 1000)
  assert.equal(lines.at(-1), '[truncated: 500 more lines]')
  assert.ok(lines.includes('[dialog] alert "after the flood" -> dismissed (default) at load'), 'the dialog line was pushed out')
  assert.ok(lines.includes('== run 390px light'))
})

for (const cmd of ['shot', 'record']) {
  test(`console log: a flood is capped in ${cmd}, and an error past the cap still exits 1 with the dialog logged`, { skip: noBrowser }, async () => {
    const out = dir(`flood-${cmd}`)
    const r = await browserRun([cmd, `${base}/flood`, '--name', 'fl', '--out', out, '--widths', '390', '--themes', 'light', ...(cmd === 'record' ? ['--steps', stepsFile([{ waitFor: 'p' }]), '--hold', '0', '--frames', '0'] : [])], { env: pwEnv })
    assert.equal(r.code, 1, r.out.slice(-2000))
    assert.match(r.out, /console error: late boom/)
    const text = readFileSync(join(out, 'fl-console.txt'), 'utf8')
    const lines = text.trimEnd().split('\n')
    assert.ok(text.length < 2.5e6, `${text.length} characters`)
    assert.ok(lines.length <= 1010, `${lines.length} lines`)
    assert.ok(lines.every(l => l.length <= 2100))
    assert.match(lines.at(-1), /^\[truncated: \d+ more lines\]$/)
    assert.match(text, /\[dialog\] alert "after the flood" -> dismissed/)
  })
}

test('record: a frames folder swapped for a link mid-run is refused: exit 2, browser closed, temp folder removed, link target untouched', { skip: noBrowser }, async () => {
  const out = dir('swap')
  const temp = mkdtempSync(join(tmpdir(), 'jbit-swap-tmp-'))
  const victimDir = dir('victim-dir')
  const frames = join(out, 'frames')
  const running = browserRun(['record', `${base}/drawer`, '--steps', stepsFile(OPEN), '--name', 'drawer', '--out', out, '--widths', '390', '--themes', 'light', '--frames', '0,1000,3000', '--hold', '0'], { env: { ...pwEnv, TMPDIR: temp } })
  const first = join(frames, 'drawer-390-light-0ms.png')
  for (let i = 0; i < 300 && !existsSync(first); i++) await new Promise(ok => setTimeout(ok, 20))
  assert.ok(existsSync(first), 'the first still never came')
  renameSync(frames, join(out, 'frames-old'))
  symlinkSync(victimDir, frames)
  const r = await running
  assert.equal(r.code, 2, r.out)
  assert.match(r.out, /frames exists and is not a real folder \(a link\?\); refused/)
  assert.doesNotMatch(r.out, /Unhandled|UnhandledPromiseRejection/)
  assert.deepEqual(readdirSync(victimDir), [])
  assert.deepEqual(readdirSync(temp).filter(f => f.startsWith('jbit-record-')), [], 'the record temp folder was left behind')
  rmSync(temp, { recursive: true, force: true })
})

// ---------- record: third security review (hostile page)

test('problems: each clipped at capture, all counted, the first 20 kept then "and N more"', () => {
  assert.equal(clip('a'.repeat(5000)).length < 2100, true)
  assert.equal(clip('short'), 'short')
  const problems = problemList()
  for (let i = 0; i < 60; i++) problems.push(`${i} ${'e'.repeat(1e6)}`)
  assert.equal(problems.length, 60, 'every problem counts, so any fails the run')
  const lines = problems.lines()
  assert.equal(lines.length, 21)
  assert.ok(lines.every(l => l.length <= 2100), `a problem of ${Math.max(...lines.map(l => l.length))} characters`)
  assert.equal(lines.at(-1), 'and 40 more')
})

test('dialog echo: the first 50 to stdout, then one "[dialog] N more" line; the file keeps its own cap', () => {
  const printed = []
  const log = boundedLog({ print: line => printed.push(line) })
  for (let i = 0; i < 300; i++) { const line = `[dialog] alert "again ${i}" -> dismissed (default) at load`; log.push(line); log.echo(`390 light ${line}`) }
  log.echoSummary()
  assert.equal(printed.length, 51)
  assert.equal(printed.at(-1), '[dialog] 250 more (all in the console log, up to its cap)')
  assert.equal(log.join('\n').split('\n').length, 300)
})

for (const cmd of ['shot', 'record']) {
  const extra = cmd === 'record' ? ['--steps', stepsFile([{ waitFor: 'p' }]), '--hold', '0', '--frames', '0'] : []
  test(`hostile page, ${cmd}: 60 big console errors and a big page error give bounded stderr, still exit 1`, { skip: noBrowser }, async () => {
    const out = dir(`errors-${cmd}`)
    const r = await browserRun([cmd, `${base}/errors`, '--name', 'er', '--out', out, '--widths', '390', '--themes', 'light', ...extra], { env: pwEnv })
    assert.equal(r.code, 1, r.out.slice(-2000))
    assert.ok(r.out.length < 100000, `${r.out.length} characters of output`)
    assert.match(r.out, /FAILED: 61 problem\(s\)/)
    assert.match(r.out, /and 41 more/)
    assert.ok(statSync(join(out, 'er-console.txt')).size < 2.5e6)
  })
  test(`hostile page, ${cmd}: an alert loop echoes 50 dialog lines and one "[dialog] N more"`, { skip: noBrowser }, async () => {
    const out = dir(`alerts-${cmd}`)
    const r = await browserRun([cmd, `${base}/alerts`, '--name', 'al', '--out', out, '--widths', '390', '--themes', 'light', ...extra], { env: pwEnv })
    assert.equal(r.code, 0, r.out.slice(-2000))
    assert.equal(r.out.split('\n').filter(l => /^390 light \[dialog\]/.test(l)).length, 50)
    assert.match(r.out, /^\[dialog\] 250 more/m)
    assert.equal(readFileSync(join(out, 'al-console.txt'), 'utf8').match(/\[dialog\] alert/g).length, 300)
  })
}

/** Start record in a private TMPDIR, wait for its jbit-record-* folder, then `act(child)`; resolves with the exit code or signal. */
async function recordUntilTemp(act, env = {}) {
  const temp = mkdtempSync(join(tmpdir(), 'jbit-exit-tmp-'))
  const out = dir('exit')
  const child = spawn(process.execPath, [SCRIPT, 'record', `${base}/drawer`, '--steps', stepsFile(OPEN), '--name', 'drawer', '--out', out, '--widths', '390', '--themes', 'light', '--hold', '20000', '--project', join(tmp, 'no-project')], { cwd: tmp, env: { ...process.env, ...pwEnv, TMPDIR: temp, ...env } })
  let output = ''
  child.stdout.on('data', d => { output += d })
  child.stderr.on('data', d => { output += d })
  const done = new Promise(ok => child.on('close', (code, signal) => ok({ code, signal })))
  const left = () => readdirSync(temp).filter(f => f.startsWith('jbit-record-'))
  for (let i = 0; i < 500 && !left().length; i++) await new Promise(ok => setTimeout(ok, 20))
  assert.equal(left().length, 1, `no record temp folder appeared: ${output}`)
  await act(child)
  const end = await done
  const after = left()
  rmSync(temp, { recursive: true, force: true })
  return { ...end, left: after, output }
}

for (const signal of ['SIGTERM', 'SIGINT']) {
  test(`record: ${signal} closes up, exits and leaves no record temp folder`, { skip: noBrowser }, async () => {
    const r = await recordUntilTemp(async child => { await new Promise(ok => setTimeout(ok, 1500)); child.kill(signal) })
    assert.equal(r.code, signal === 'SIGINT' ? 130 : 143, `${JSON.stringify(r)}`)
    assert.deepEqual(r.left, [], 'the record temp folder was left behind')
  })
}

test('record: a crash (an uncaught error) still removes the record temp folder', { skip: noBrowser }, async () => {
  const r = await recordUntilTemp(async () => {}, { JBIT_CAPTURE_TEST_CRASH_MS: '1500' })
  assert.match(r.output, /test crash/)
  assert.notEqual(r.code, 0)
  assert.deepEqual(r.left, [], 'the record temp folder was left behind')
})

test('page text is clipped where it is captured: a 1 MB console error or page error reaches note and problem cut', () => {
  const handlers = {}
  const page = { on: (ev, fn) => { handlers[ev] = fn } }
  const notes = []
  const problems = []
  watchPage({ on() {} }, page, '390 light', () => ({ label: 'load' }), { log: boundedLog(), note: t => notes.push(t), problem: t => problems.push(t) })
  handlers.console({ type: () => 'error', text: () => 'c'.repeat(1e6), location: () => ({ url: `http://x/${'u'.repeat(1e6)}`, lineNumber: 1 }) })
  handlers.pageerror(new Error('p'.repeat(1e6)))
  assert.equal(problems.length, 2)
  for (const t of [...notes, ...problems]) assert.ok(t.length < 4500, `${t.slice(0, 40)}… is ${t.length} characters`)
})
