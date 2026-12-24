// A host test file stopped by SIGINT or SIGTERM mid-run leaves no jbit-* folder behind (test-temp.mjs).
import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const HOSTS = dirname(fileURLToPath(import.meta.url))
const HELPER = pathToFileURL(join(HOSTS, 'test-temp.mjs')).href
const roots = []
after(() => roots.forEach(d => rmSync(d, { recursive: true, force: true })))
// A private temp root per run, so the assertion races no other process's jbit-* folders
const privateRoot = () => {
  const d = mkdtempSync(join(tmpdir(), 'test-temp-root-'))
  roots.push(d)
  return d
}
const jbit = root => readdirSync(root).filter(n => n.startsWith('jbit-'))
const sleep = ms => new Promise(r => setTimeout(r, ms))

async function until(what, cond, ms = 20000) {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(5)) if (cond()) return
  throw new Error(`timed out waiting for ${what}`)
}

// Start args under TMPDIR=root, wait for its first jbit-* folder, signal it (or its process group), and report how it ended.
async function stopMidRun(args, sig, { group = false, root = privateRoot(), ready = () => jbit(root).length > 0 } = {}) {
  const env = { ...process.env, TMPDIR: root }
  delete env.NODE_TEST_CONTEXT // else a nested node --test skips its files
  const child = spawn(process.execPath, args, { cwd: dirname(HOSTS), env, stdio: ['ignore', 'pipe', 'pipe'], detached: group })
  let out = ''
  child.stdout.on('data', b => { out += b })
  child.stderr.on('data', b => { out += b })
  const ended = new Promise(r => child.on('exit', (code, signal) => r({ code, signal })))
  let done = false
  ended.then(() => { done = true })
  await until('a jbit-* folder', () => done || ready(root))
  assert.ok(!done, `the run ended before it was signalled:\n${out}`)
  if (group) process.kill(-child.pid, sig)
  else child.kill(sig)
  const end = await ended
  return { ...end, root, out }
}

for (const [sig, code] of [['SIGTERM', 143], ['SIGINT', 130]]) {
  test(`a real host test file stopped with ${sig} mid-run exits ${code} and leaves no jbit-* folder`, async () => {
    const r = await stopMidRun([join(HOSTS, 'grok', 'hook.test.mjs')], sig)
    assert.equal(r.code, code, r.out)
    assert.deepEqual(jbit(r.root), [])
  })
}

test('a host test file run by node --test, its process group sent SIGINT (a Ctrl-C), leaves no jbit-* folder', async () => {
  const r = await stopMidRun(['--test', join(HOSTS, 'codex', 'hook.test.mjs')], 'SIGINT', { group: true })
  // The file's process is the runner's child and may outlive it briefly: wait for it to finish cleaning
  await until('the runner child to clean up', () => jbit(r.root).length === 0, 10000).catch(() => {})
  assert.deepEqual(jbit(r.root), [])
})

// A fixture using the helper the way the host files do: folders from several "files", a tracked child, then a hang.
function fixture(root, extra = '') {
  const f = join(root, 'fixture.mjs')
  const pidFile = join(root, 'child.pid')
  writeFileSync(f, `
import { spawn } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import { makeTemp, track } from ${JSON.stringify(HELPER)}
import * as again from ${JSON.stringify(HELPER + '?again')}
${extra}
makeTemp('jbit-a-'); makeTemp('jbit-b-'); again.makeTemp('jbit-c-')
const child = track(spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' }))
writeFileSync(${JSON.stringify(pidFile)}, String(child.pid))
setInterval(() => {}, 1000)
`)
  return { f, pidFile }
}
const alive = pid => { try { process.kill(pid, 0); return true } catch { return false } }

for (const [sig, code] of [['SIGTERM', 143], ['SIGINT', 130]]) {
  test(`a fixture using the helper, stopped with ${sig}, removes every folder, kills its tracked child and exits ${code}`, async () => {
    const root = privateRoot()
    const { f, pidFile } = fixture(root)
    const r = await stopMidRun([f], sig, { root, ready: () => readdirSync(root).includes('child.pid') })
    assert.equal(r.code, code, r.out)
    assert.deepEqual(jbit(root), [])
    const pid = Number(readFileSync(pidFile, 'utf8'))
    await until('the tracked child to die', () => !alive(pid), 5000)
  })
}

test('another signal listener keeps the exit: the helper cleans up and leaves the exit code to it', async () => {
  const root = privateRoot()
  const { f } = fixture(root, `process.on('SIGTERM', () => setTimeout(() => process.exit(7), 50))`)
  const r = await stopMidRun([f], 'SIGTERM', { root, ready: () => readdirSync(root).includes('child.pid') })
  assert.equal(r.code, 7, r.out)
  assert.deepEqual(jbit(root), [])
})

test('a fixture that ends normally still removes its folders on exit', async () => {
  const root = privateRoot()
  const f = join(root, 'plain.mjs')
  writeFileSync(f, `import { makeTemp } from ${JSON.stringify(HELPER)}\nmakeTemp('jbit-x-'); makeTemp('jbit-y-')\n`)
  const child = spawn(process.execPath, [f], { env: { ...process.env, TMPDIR: root }, stdio: 'ignore' })
  const code = await new Promise(r => child.on('exit', r))
  assert.equal(code, 0)
  assert.deepEqual(jbit(root), [])
})
