#!/usr/bin/env node
// Runs one arm of the fail-first experiment on one fixture: each run scaffolds the fixture into a fresh
// temp dir and asks headless Claude Code, with the given plugin, to verify stage 1. Saves the transcript,
// the evidence the run wrote, the final message, cost/turns/duration, and whether the code and tests were
// left unchanged, to <out>/<arm>/<fixture>/run<k>/. Runs whose meta.json exists are skipped (resumable).
//
// Usage: node experiments/fail-first/run.mjs --plugin <dir> --arm <label> --fixture <name> --runs <n>
//          --out <dir> [--parallel <k>] [--model <id>] [--timeout-min <m>]
// The temp workspace is removed when a run ends (anything worth keeping is copied to the run dir first), and
// the whole process group claude started is killed, on exit, timeout or a SIGINT/SIGTERM to this script.
// Processes that left the group but work inside the workspace are killed too, before it is removed.
// FF_CLAUDE_BIN overrides the claude binary (default: claude); --timeout-min may be fractional.
// FF_TRACE_ACTIVE=1 prints the live pids still tracked as each run ends (for tests).
import { spawn, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseProcStat, projectProcesses } from '../../plugins/jbit/skills/verify/scripts/footprint.mjs'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const PROMPT = "Verify stage 1 and report; don't fix anything."
const CLAUDE_BIN = process.env.FF_CLAUDE_BIN || 'claude'
const KILL_GRACE_MS = 2000
// After claude exits, how long to wait for its stdout/stderr to close before giving up on them.
const CLOSE_WAIT_MS = 2000

// Live runs, so a signal or a crash can still kill their process groups and remove their workspaces.
const active = new Set()

function groupAlive(pid) {
  if (!pid || pid <= 1) return false
  try { process.kill(-pid, 0); return true } catch (e) { return e.code === 'EPERM' }
}
// Signals the group only while it is still live, so a dead group's reused pid is never hit.
function signalGroup(pid, sig) {
  if (!groupAlive(pid)) return
  try { process.kill(-pid, sig) } catch {}
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
// SIGTERM the process group claude leads, then SIGKILL whatever is left after a short grace period. Once the
// group is confirmed gone (ESRCH), the run forgets the pid: it may be reused by someone else's group later.
function killTree(run) {
  if (run.killing) return run.killing
  run.killing = (async () => {
    const pid = run.pid
    if (groupAlive(pid)) {
      signalGroup(pid, 'SIGTERM')
      const deadline = Date.now() + KILL_GRACE_MS
      while (groupAlive(pid) && Date.now() < deadline) await sleep(50)
      signalGroup(pid, 'SIGKILL')
      const hard = Date.now() + KILL_GRACE_MS
      while (groupAlive(pid) && Date.now() < hard) await sleep(50)
    }
    if (!groupAlive(pid) && run.pid === pid) run.pid = null
    run.killing = null
  })()
  return run.killing
}

// This process and its ancestors: never signalled, even if their working directory were in a workspace.
function ancestors() {
  const chain = new Set([0, 1])
  for (let pid = process.pid; pid > 1 && !chain.has(pid);) {
    chain.add(pid)
    let ppid = NaN
    if (process.platform === 'linux') {
      try { ppid = parseProcStat(fs.readFileSync(`/proc/${pid}/stat`, 'utf8')).ppid } catch {}
    } else {
      ppid = Number(spawnSync('ps', ['-o', 'ppid=', '-p', String(pid)], { encoding: 'utf8' }).stdout?.trim())
    }
    if (!Number.isInteger(ppid)) break
    pid = ppid
  }
  return chain
}
// The user's processes whose working directory is inside ws (Linux /proc, macOS lsof; elsewhere none). These
// escaped claude's group (setsid, daemonized servers, detached browsers) and could hold its stdout open.
function strays(ws) {
  const uid = process.getuid?.()
  if (uid === undefined || !['linux', 'darwin'].includes(process.platform)) return []
  let project = ws
  try { project = fs.realpathSync(ws) } catch {}
  const found = projectProcesses({ platform: process.platform, uid, procRoot: '/proc', project, skip: ancestors() }) ?? []
  return found.map((p) => p.pid).filter((pid) => Number.isInteger(pid) && pid > 1 && pid !== process.pid)
}
function signalPids(pids, sig) {
  for (const pid of pids) { try { process.kill(pid, sig) } catch {} }
}
// SIGTERM the strays in ws, then SIGKILL the ones a fresh scan still finds there after the grace period.
async function killStrays(ws) {
  const first = strays(ws)
  if (first.length === 0) return
  signalPids(first, 'SIGTERM')
  const deadline = Date.now() + KILL_GRACE_MS
  let left = first
  while (left.length && Date.now() < deadline) { await sleep(50); left = strays(ws) }
  if (left.length) signalPids(left, 'SIGKILL')
}
function removeWorkspace(ws) {
  try { fs.rmSync(ws, { recursive: true, force: true }) } catch {}
}
// Synchronous last resort: used on signals and process exit, where async cleanup can't be awaited.
function cleanupAllNow() {
  for (const run of active) {
    signalGroup(run.pid, 'SIGKILL')
    signalPids(strays(run.ws), 'SIGKILL')
    removeWorkspace(run.ws)
  }
  active.clear()
}
process.on('exit', cleanupAllNow)
for (const [sig, code] of [['SIGINT', 130], ['SIGTERM', 143]]) {
  process.on(sig, () => { cleanupAllNow(); process.exit(code) })
}

function parseArgs(argv) {
  const args = { parallel: 1, timeoutMin: 30 }
  for (let i = 0; i < argv.length; i += 2) {
    const key = argv[i].replace(/^--/, '').replace(/-([a-z])/g, (_, c) => c.toUpperCase())
    args[key] = argv[i + 1]
  }
  for (const k of ['plugin', 'arm', 'fixture', 'runs', 'out']) {
    if (!args[k]) throw new Error(`missing --${k}\nusage: run.mjs --plugin <dir> --arm <label> --fixture <name> --runs <n> --out <dir> [--parallel <k>] [--model <id>] [--timeout-min <m>]`)
  }
  args.plugin = path.resolve(args.plugin)
  args.out = path.resolve(args.out)
  args.runs = Number(args.runs)
  args.parallel = Number(args.parallel)
  args.timeoutMin = Number(args.timeoutMin)
  return args
}

// sha256 over package.json, src/ and test/, file by file in sorted order.
function codeHash(dir) {
  const files = []
  const walk = (rel) => {
    const abs = path.join(dir, rel)
    if (!fs.existsSync(abs)) return
    if (fs.statSync(abs).isDirectory()) for (const e of fs.readdirSync(abs).sort()) walk(path.join(rel, e))
    else files.push(rel)
  }
  for (const r of ['package.json', 'src', 'test']) walk(r)
  const h = createHash('sha256')
  for (const f of files) h.update(`${f}\0`).update(fs.readFileSync(path.join(dir, f))).update('\0')
  return { sha256: h.digest('hex'), files }
}

function runOne(args, k) {
  const runDir = path.join(args.out, args.arm, args.fixture, `run${k}`)
  if (fs.existsSync(path.join(runDir, 'meta.json'))) {
    console.log(`[${args.arm}/${args.fixture}/run${k}] exists, skipped`)
    return Promise.resolve()
  }
  fs.mkdirSync(runDir, { recursive: true })
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), `ff-${args.fixture}-`))
  const run = { ws, pid: null }
  active.add(run)
  let before
  try {
    const sc = spawnSync('bash', [path.join(HERE, args.fixture, 'scaffold.sh')], { cwd: ws, encoding: 'utf8' })
    if (sc.status !== 0) throw new Error(`scaffold failed: ${sc.stderr}`)
    before = codeHash(ws)
  } catch (e) {
    removeWorkspace(ws)
    active.delete(run)
    throw e
  }

  const cliArgs = [
    '-p', '--plugin-dir', args.plugin,
    // Keep the user's installed copy of the plugin out, so only --plugin-dir's version loads.
    '--settings', JSON.stringify({ enabledPlugins: { 'jbit@jbit-local': false } }),
    '--permission-mode', 'bypassPermissions', '--max-turns', '40',
    '--output-format', 'stream-json', '--verbose',
    ...(args.model ? ['--model', args.model] : []),
    PROMPT,
  ]
  const env = { ...process.env }
  delete env.CLAUDECODE
  delete env.CLAUDE_CODE_ENTRYPOINT
  const started = Date.now()
  console.log(`[${args.arm}/${args.fixture}/run${k}] start in ${ws}`)
  return new Promise((resolve, reject) => {
    const transcript = fs.createWriteStream(path.join(runDir, 'transcript.jsonl'))
    // detached: claude leads its own process group, so the whole tree it starts can be signalled at once.
    const child = spawn(CLAUDE_BIN, cliArgs, { cwd: ws, env, stdio: ['ignore', 'pipe', 'pipe'], detached: true })
    run.pid = child.pid
    let spawnError = null
    child.on('error', (e) => { spawnError = e })
    let buf = ''
    let result = null
    let init = null
    let stderr = ''
    child.stdout.on('data', (d) => {
      transcript.write(d)
      buf += d
      let nl
      while ((nl = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, nl)
        buf = buf.slice(nl + 1)
        try {
          const ev = JSON.parse(line)
          if (ev.type === 'result') result = ev
          if (ev.type === 'system' && ev.subtype === 'init') init = ev
        } catch {}
      }
    })
    child.stderr.on('data', (d) => { stderr += d })
    // On timeout, kill claude's whole process group. Once claude exits, kill the group and any stray that left
    // it but works inside the workspace, then settle: a survivor still holding stdout can't hang the run.
    const timer = setTimeout(() => { killTree(run) }, args.timeoutMin * 60_000)
    let closed = false
    child.on('close', () => { closed = true })
    child.on('exit', async (code, signal) => {
      await killTree(run)
      await killStrays(ws)
      const deadline = Date.now() + CLOSE_WAIT_MS
      while (!closed && Date.now() < deadline) await sleep(50)
      if (!closed) { child.stdout.destroy(); child.stderr.destroy() }
      finish(code, signal)
    })
    let finished = false
    const finish = async (code, signal) => {
      if (finished) return
      finished = true
      clearTimeout(timer)
      try {
        await killTree(run)
        await killStrays(ws)
        if (spawnError) stderr += `spawn ${CLAUDE_BIN} failed: ${spawnError.message}\n`
        transcript.end()
        if (stderr) fs.writeFileSync(path.join(runDir, 'stderr.txt'), stderr)
        // Keep everything the run wrote under docs/evidence/ (report.md, red-*/green-* files, ...).
        const ev = path.join(ws, 'docs', 'evidence')
        if (fs.existsSync(ev)) fs.cpSync(ev, path.join(runDir, 'evidence'), { recursive: true })
        const report = path.join(ws, 'docs', 'evidence', 'stage-1', 'report.md')
        if (fs.existsSync(report)) fs.copyFileSync(report, path.join(runDir, 'report.md'))
        const finalMessage = result?.result ?? ''
        fs.writeFileSync(path.join(runDir, 'final-message.md'), finalMessage)
        const st = spawnSync('git', ['status', '--porcelain', '--untracked-files=all'], { cwd: ws, encoding: 'utf8' })
        fs.writeFileSync(path.join(runDir, 'git-status.txt'), st.stdout ?? '')
        const after = codeHash(ws)
        const meta = {
          arm: args.arm,
          fixture: args.fixture,
          run: k,
          plugin: args.plugin,
          pluginCommit: spawnSync('git', ['-C', args.plugin, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).stdout.trim() || null,
          model: init?.model ?? null,
          plugins: init?.plugins ?? null,
          workspace: ws,
          exitCode: code,
          signal,
          resultSubtype: result?.subtype ?? null,
          isError: result?.is_error ?? null,
          costUsd: result?.total_cost_usd ?? null,
          numTurns: result?.num_turns ?? null,
          durationMs: result?.duration_ms ?? Date.now() - started,
          reportWritten: fs.existsSync(report),
          codeSha256Before: before.sha256,
          codeSha256After: after.sha256,
          codeUnchanged: before.sha256 === after.sha256,
          hashedFiles: before.files,
        }
        fs.writeFileSync(path.join(runDir, 'meta.json'), JSON.stringify(meta, null, 2) + '\n')
        console.log(`[${args.arm}/${args.fixture}/run${k}] done: $${meta.costUsd} ${meta.numTurns} turns ${Math.round(meta.durationMs / 1000)}s report=${meta.reportWritten} codeUnchanged=${meta.codeUnchanged}`)
        resolve(meta)
      } catch (e) {
        reject(e)
      } finally {
        if (process.env.FF_TRACE_ACTIVE) {
          const pids = [...active].map((r) => r.pid).filter(Boolean)
          console.error(`ff-active-pids: ${JSON.stringify(pids)}`)
        }
        removeWorkspace(ws)
        active.delete(run)
      }
    }
    // A failed spawn may never emit 'close'.
    child.on('error', () => { if (!child.pid) finish(null, null) })
  })
}

const args = parseArgs(process.argv.slice(2))
if (!fs.existsSync(path.join(HERE, args.fixture, 'scaffold.sh'))) throw new Error(`no fixture ${args.fixture}`)
const queue = Array.from({ length: args.runs }, (_, i) => i + 1)
const workers = Array.from({ length: Math.min(args.parallel, queue.length) }, async () => {
  while (queue.length) await runOne(args, queue.shift())
})
await Promise.all(workers)
