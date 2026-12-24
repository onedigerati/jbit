#!/usr/bin/env node
// JBIT footprint: did a run leave the machine as it found it? `snap` records the current user's temp entries, the
// project's untracked and ignored paths, the user's listening TCP ports and the user's processes working inside the
// project; `diff` lists what is new since. Node built-ins only. It only reads: it never follows a symlink in the temp
// folder, never deletes, kills or closes anything, and escapes every name the system gives it before printing.
// Run `node footprint.mjs --help` for usage.
import { spawnSync } from 'node:child_process'
import { lstatSync, readFileSync, readdirSync, readlinkSync, realpathSync, writeFileSync } from 'node:fs'
import { tmpdir as osTmpdir } from 'node:os'
import { basename, dirname, isAbsolute, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const SELF = fileURLToPath(import.meta.url)

/** Exit codes, also listed in --help. */
export const EXIT = { ok: 0, found: 1, usage: 2 }
/** Items shown per list before `… and <k> more <kind>`. */
export const CAP = 50
/** Longest command shown for a process, in characters. */
export const MAX_COMMAND = 200
export const KINDS = { temp: 'temp entries', repo: 'repo paths', ports: 'ports', processes: 'processes' }

const HELP = `JBIT footprint — prove a run left the machine as it found it.

Usage:
  node footprint.mjs snap <file> [--project <dir>]   record a snapshot as JSON in <file>
  node footprint.mjs diff <file> [--project <dir>]   list what is new since that snapshot
  node footprint.mjs --help

Keep <file> outside the project (a scratch folder); the snap file itself never shows up as new.
  --project <dir>   the project to look in, default the git top level of the current directory

What is compared, for the current user only:
  temp:     top-level entries of the temp folder (os.tmpdir()) owned by you; symlinks there are never followed
  repo:     untracked (??) and ignored (!!) paths from git status --porcelain --ignored --untracked-files=all,
            run read-only (GIT_OPTIONAL_LOCKS=0, fsmonitor off)
  port:     listening TCP ports you own (Linux /proc/net/tcp and tcp6, macOS lsof); elsewhere it prints
            "ports: not supported here" and goes on
  process:  your processes whose working directory is inside the project (Linux /proc, macOS lsof), keyed by pid
            and start time so a reused pid still counts as new; footprint itself and its parent chain are left out

diff prints one line per new item, sorted: "temp: <name>", "repo: <path>", "port: <number>",
"process: <pid> <command>", then a summary line. Each list stops at ${CAP} items, then "… and <k> more <kind>".
Every name is untrusted text: control characters, newlines and other non-printables are escaped (\\x1b, \\n,
\\u{202e}) and a backslash is written \\\\, so one item is always one line. footprint only reads; it never acts on
what it finds.

Exit codes: 0 nothing new; 1 something new; 2 usage error, or the snap file or project can't be read.`

class Exit extends Error {
  constructor(code, message) { super(message); this.code = code }
}

// ---------- pure helpers

const UNSAFE = /^[\p{Cf}\p{Zl}\p{Zp}\p{Co}\p{Cn}\p{Cs}]$/u

/** A name safe to print on one line: control characters, newlines and other non-printables escaped, `\` doubled. */
export function escapeName(s) {
  let out = ''
  for (const ch of String(s)) {
    const c = ch.codePointAt(0)
    if (ch === '\\') out += '\\\\'
    else if (ch === '\n') out += '\\n'
    else if (ch === '\r') out += '\\r'
    else if (ch === '\t') out += '\\t'
    else if (c < 0x20 || (c >= 0x7f && c <= 0x9f)) out += `\\x${c.toString(16).padStart(2, '0')}`
    else if (UNSAFE.test(ch)) out += `\\u{${c.toString(16)}}`
    else out += ch
  }
  return out
}

/** The first n items, then `… and <k> more <kind>` when there were more. */
export function cap(list, n, kind) {
  if (list.length <= n) return list.slice()
  return [...list.slice(0, n), `… and ${list.length - n} more ${kind}`]
}

/** Listening ports (state 0A) owned by uid in a /proc/net/tcp or tcp6 table, sorted and unique. */
export function parseProcNetTcp(text, uid) {
  const ports = new Set()
  for (const line of String(text).split('\n').slice(1)) {
    const f = line.trim().split(/\s+/)
    if (f.length < 8 || f[3] !== '0A' || Number(f[7]) !== uid) continue
    const port = parseInt(f[1].split(':').pop(), 16)
    if (Number.isInteger(port) && port > 0) ports.add(port)
  }
  return [...ports].sort((a, b) => a - b)
}

/** Ports in `lsof -Fn` output (lines n*:8080, n127.0.0.1:8080, n[::1]:8080), sorted and unique. */
export function parseLsofListen(text) {
  const ports = new Set()
  for (const line of String(text).split('\n')) {
    const m = /^n.*:(\d+)$/.exec(line.trim())
    if (m) ports.add(Number(m[1]))
  }
  return [...ports].sort((a, b) => a - b)
}

/** [{ pid, cwd }] from `lsof -a -d cwd -u <uid> -Fpn` output. */
export function parseLsofCwd(text) {
  const out = []
  let pid = null
  for (const line of String(text).split('\n')) {
    if (line.startsWith('p')) pid = Number(line.slice(1))
    else if (line.startsWith('n') && Number.isInteger(pid)) out.push({ pid, cwd: line.slice(1) })
  }
  return out
}

/** { state, ppid, start } from a /proc/<pid>/stat line; the command may hold spaces and parentheses. */
export function parseProcStat(text) {
  const s = String(text)
  const f = s.slice(s.lastIndexOf(')') + 2).trim().split(/\s+/)
  return { state: f[0], ppid: Number(f[1]), start: f[19] }
}

/** Is path the project or inside it? */
export function inside(path, project) {
  return path === project || path.startsWith(project.endsWith(sep) ? project : project + sep)
}

/** Paths with status ?? or !! from `git status --porcelain -z` output, rename sources skipped. */
export function parsePorcelainZ(text) {
  const out = []
  const parts = String(text).split('\0')
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i]
    if (p.length < 4) continue
    const xy = p.slice(0, 2)
    if (xy === '??' || xy === '!!') out.push(p.slice(3))
    if (xy[0] === 'R' || xy[0] === 'C') i++ // the next field is the source path
  }
  return out
}

const byString = (a, b) => (a < b ? -1 : a > b ? 1 : 0)
const processKey = p => `${p.pid}@${p.start}`

/** What is in after and not in before, each list sorted; the snap file itself is never new. */
export function diffSnapshots(before, after) {
  const was = list => new Set(list ?? [])
  const temp = was(before.temp)
  const repo = was(before.repo)
  const ports = was(before.ports)
  const procs = new Set((before.processes ?? []).map(processKey))
  return {
    temp: (after.temp ?? []).filter(n => !temp.has(n) && n !== before.self?.temp).sort(byString),
    repo: (after.repo ?? []).filter(p => !repo.has(p) && p !== before.self?.repo).sort(byString),
    ports: after.ports === null ? null : (after.ports ?? []).filter(p => !ports.has(p)).sort((a, b) => a - b),
    processes: after.processes === null ? null
      : (after.processes ?? []).filter(p => !procs.has(processKey(p))).sort((a, b) => a.pid - b.pid || byString(String(a.start), String(b.start))),
  }
}

/** The diff as output lines: every item escaped, each list capped, notes for what this system can't list, a summary. */
export function formatDiff(d, { n = CAP, notes = [] } = {}) {
  const lines = [
    ...cap(d.temp.map(x => `temp: ${escapeName(x)}`), n, KINDS.temp),
    ...cap(d.repo.map(x => `repo: ${escapeName(x)}`), n, KINDS.repo),
    ...cap((d.ports ?? []).map(x => `port: ${escapeName(x)}`), n, KINDS.ports),
    ...cap((d.processes ?? []).map(p => `process: ${escapeName(p.pid)} ${escapeName(String(p.command).slice(0, MAX_COMMAND))}`), n, KINDS.processes),
  ]
  if (d.ports === null) lines.push('ports: not supported here')
  if (d.processes === null) lines.push('processes: not supported here')
  for (const note of notes) lines.push(escapeName(note))
  const total = d.temp.length + d.repo.length + (d.ports?.length ?? 0) + (d.processes?.length ?? 0)
  lines.push(total === 0 ? 'footprint: nothing new'
    : `footprint: ${total} new (temp ${d.temp.length}, repo ${d.repo.length}, ports ${d.ports?.length ?? 0}, processes ${d.processes?.length ?? 0})`)
  return lines
}

// ---------- reading the system

function run(cmd, args, env = {}) {
  const r = spawnSync(cmd, args, { cwd: '/', encoding: 'utf8', maxBuffer: 64 << 20, env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'pipe'] })
  return r.error || r.status !== 0 ? null : r.stdout
}

const read = file => { try { return readFileSync(file, 'utf8') } catch { return null } }

/** Top-level entries of dir owned by uid (every entry when uid is unknown); lstat only, so no symlink is followed. */
export function tempEntries(dir, uid, lstat = lstatSync) {
  let names
  try { names = readdirSync(dir) } catch (e) { throw new Exit(EXIT.usage, `can't read the temp folder ${dir}: ${e.code ?? e.message}`) }
  const out = []
  for (const name of names) {
    let st
    try { st = lstat(resolve(dir, name)) } catch { continue } // gone already
    if (uid === undefined || st.uid === uid) out.push(name)
  }
  return out.sort(byString)
}

/** Untracked and ignored paths under project, or null when it isn't in a git work tree. */
export function repoPaths(project) {
  const out = run('git', ['-c', 'core.fsmonitor=false', '-C', project, 'status', '--porcelain', '-z', '--ignored', '--untracked-files=all', '--', '.'], { GIT_OPTIONAL_LOCKS: '0' })
  return out === null ? null : parsePorcelainZ(out).sort(byString)
}

/** Listening ports of uid, or null where this platform isn't supported. */
export function listeningPorts({ platform, uid, procRoot }) {
  if (platform === 'linux') {
    const tables = [read(`${procRoot}/net/tcp`), read(`${procRoot}/net/tcp6`)].filter(t => t !== null)
    if (tables.length === 0) return null
    return [...new Set(tables.flatMap(t => parseProcNetTcp(t, uid)))].sort((a, b) => a - b)
  }
  if (platform === 'darwin') {
    const out = run('lsof', ['-nP', '-iTCP', '-sTCP:LISTEN', '-a', '-u', String(uid), '-Fn'])
    return out === null ? [] : parseLsofListen(out) // lsof exits 1 when nothing listens
  }
  return null
}

/** Linux: pids of selfPid and its parents, read from <procRoot>/<pid>/stat. */
function procChain(procRoot, selfPid) {
  const chain = new Set()
  for (let pid = selfPid; pid > 0 && !chain.has(pid);) {
    chain.add(pid)
    const stat = read(`${procRoot}/${pid}/stat`)
    if (stat === null) break
    pid = parseProcStat(stat).ppid
  }
  return chain
}

function psChain(selfPid) {
  const chain = new Set()
  for (let pid = selfPid; pid > 1 && !chain.has(pid);) {
    chain.add(pid)
    pid = Number((run('ps', ['-o', 'ppid=', '-p', String(pid)]) ?? '').trim())
  }
  return chain
}

/** Processes of uid whose working directory is inside project, minus `skip` pids: [{ pid, start, command }], or null. */
export function projectProcesses({ platform, uid, procRoot, project, skip }) {
  if (platform === 'linux') {
    let pids
    try { pids = readdirSync(procRoot).filter(n => /^\d+$/.test(n)).map(Number) } catch { return null }
    const out = []
    for (const pid of pids) {
      if (skip.has(pid)) continue
      const status = read(`${procRoot}/${pid}/status`)
      const m = status && /^Uid:\s+(\d+)/m.exec(status)
      if (!m || Number(m[1]) !== uid) continue
      let cwd
      try { cwd = readlinkSync(`${procRoot}/${pid}/cwd`) } catch { continue }
      if (!inside(cwd, project)) continue
      const stat = read(`${procRoot}/${pid}/stat`)
      if (stat === null) continue
      const cmdline = (read(`${procRoot}/${pid}/cmdline`) ?? '').replace(/\0+$/, '').replace(/\0/g, ' ')
      const command = cmdline || (read(`${procRoot}/${pid}/comm`) ?? '').trim() || '?'
      out.push({ pid, start: parseProcStat(stat).start, command })
    }
    return out.sort((a, b) => a.pid - b.pid)
  }
  if (platform === 'darwin') {
    const lsof = run('lsof', ['-a', '-d', 'cwd', '-u', String(uid), '-Fpn'])
    if (lsof === null) return []
    const found = parseLsofCwd(lsof).filter(p => !skip.has(p.pid) && inside(p.cwd, project))
    if (found.length === 0) return []
    const ps = run('ps', ['-o', 'pid=,lstart=,command=', '-p', found.map(p => p.pid).join(',')]) ?? ''
    const out = []
    for (const line of ps.split('\n')) {
      const f = line.trim().split(/\s+/)
      if (f.length < 7) continue
      out.push({ pid: Number(f[0]), start: f.slice(1, 6).join(' '), command: line.trim().split(/\s+/).slice(6).join(' ') })
    }
    return out.sort((a, b) => a.pid - b.pid)
  }
  return null
}

/** The git top level of dir, or null. */
export function gitTop(dir) {
  const out = run('git', ['-C', dir, 'rev-parse', '--show-toplevel'], { GIT_OPTIONAL_LOCKS: '0' })
  return out === null ? null : out.trim()
}

/**
 * A snapshot of the machine as it is now. Everything that touches the system is injectable for tests:
 * uid, tmpdir, procRoot, platform, selfPid (whose parent chain is left out), lstat.
 */
export function snapshot({ project, snapFile, uid = process.getuid?.(), tmpdir = osTmpdir(), procRoot = '/proc', platform = process.platform,
  selfPid = process.pid, skipChain = true, lstat = lstatSync } = {}) {
  const skip = !skipChain ? new Set([selfPid])
    : platform === 'linux' ? procChain(procRoot, selfPid) : platform === 'darwin' ? psChain(selfPid) : new Set([selfPid])
  const top = gitTop(project)
  const self = { temp: null, repo: null }
  if (snapFile) {
    const real = realOr(dirname(snapFile))
    if (real === realOr(tmpdir)) self.temp = basename(snapFile)
    const file = resolve(real, basename(snapFile))
    if (top && inside(file, realOr(top))) self.repo = relative(realOr(top), file).split(sep).join('/')
  }
  return {
    version: 1,
    project,
    tmpdir,
    platform,
    self,
    temp: tempEntries(tmpdir, uid, lstat),
    repo: top ? repoPaths(project) ?? [] : [],
    gitRepo: Boolean(top),
    ports: listeningPorts({ platform, uid, procRoot }),
    processes: projectProcesses({ platform, uid, procRoot, project, skip }),
  }
}

const realOr = p => { try { return realpathSync(p) } catch { return resolve(p) } }

const isStringList = v => Array.isArray(v) && v.every(x => typeof x === 'string')

/** A snapshot read back from disk, checked for shape. */
export function readSnap(file) {
  let data
  try { data = JSON.parse(readFileSync(file, 'utf8')) } catch (e) { throw new Exit(EXIT.usage, `can't read the snap file ${file}: ${e.code ?? e.message}`) }
  const ok = data && data.version === 1 && typeof data.project === 'string' && isStringList(data.temp) && isStringList(data.repo)
    && (data.ports === null || (Array.isArray(data.ports) && data.ports.every(Number.isInteger)))
    && (data.processes === null || (Array.isArray(data.processes) && data.processes.every(p => p && Number.isInteger(p.pid) && typeof p.command === 'string')))
  if (!ok) throw new Exit(EXIT.usage, `${file} isn't a footprint snap file`)
  return data
}

// ---------- CLI

function parseArgs(argv) {
  const opts = { _: [] }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a === '--project') {
      if (i + 1 >= argv.length) throw new Exit(EXIT.usage, '--project needs a value')
      opts.project = argv[++i]
    } else if (a === '--help' || a === '-h') opts.help = true
    else if (a.startsWith('-')) throw new Exit(EXIT.usage, `unknown option ${a} (see --help)`)
    else opts._.push(a)
  }
  return opts
}

function projectDir(opt, cwd) {
  if (opt !== undefined) {
    const dir = resolve(cwd, opt)
    try { if (!lstatSync(realpathSync(dir)).isDirectory()) throw new Error('not a folder') } catch (e) { throw new Exit(EXIT.usage, `can't read the project ${dir}: ${e.code ?? e.message}`) }
    return realpathSync(dir)
  }
  const top = gitTop(cwd)
  if (!top) throw new Exit(EXIT.usage, `${cwd} isn't in a git work tree: pass --project <dir>`)
  return realOr(top)
}

/**
 * Run the CLI. Returns the exit code. `io` injects { cwd, out, err } and any snapshot option (uid, tmpdir, procRoot,
 * platform, selfPid, lstat) for tests.
 */
export function main(argv, io = {}) {
  const { cwd = process.cwd(), out = s => process.stdout.write(s + '\n'), err = s => process.stderr.write(s + '\n'), ...system } = io
  try {
    const opts = parseArgs(argv)
    if (opts.help) { out(HELP); return EXIT.ok }
    const [cmd, file, ...extra] = opts._
    if (!['snap', 'diff'].includes(cmd)) throw new Exit(EXIT.usage, cmd ? `unknown command ${cmd} (see --help)` : 'say snap or diff (see --help)')
    if (!file) throw new Exit(EXIT.usage, `${cmd} needs a snap file (see --help)`)
    if (extra.length) throw new Exit(EXIT.usage, `unexpected ${extra.join(' ')} (see --help)`)
    const snapFile = isAbsolute(file) ? file : resolve(cwd, file)
    const project = projectDir(opts.project, cwd)
    if (cmd === 'snap') {
      const snap = snapshot({ ...system, project, snapFile, skipChain: false })
      try { writeFileSync(snapFile, JSON.stringify(snap) + '\n') } catch (e) { throw new Exit(EXIT.usage, `can't write the snap file ${snapFile}: ${e.code ?? e.message}`) }
      out(`footprint: snap saved (temp ${snap.temp.length}, repo ${snap.repo.length}, ports ${snap.ports?.length ?? 'not supported'}, processes ${snap.processes?.length ?? 'not supported'})`)
      return EXIT.ok
    }
    const before = readSnap(snapFile)
    if (before.project !== project) throw new Exit(EXIT.usage, `the snap was taken for ${escapeName(before.project)}, not ${escapeName(project)}`)
    const now = snapshot({ ...system, project, snapFile: null, skipChain: true })
    const notes = now.gitRepo ? [] : ['repo paths: not a git work tree here, none compared']
    const d = diffSnapshots(before, now)
    for (const line of formatDiff(d, { notes })) out(line)
    const total = d.temp.length + d.repo.length + (d.ports?.length ?? 0) + (d.processes?.length ?? 0)
    return total === 0 ? EXIT.ok : EXIT.found
  } catch (e) {
    if (e instanceof Exit) { err(e.message); return e.code }
    err(e?.stack ?? String(e))
    return EXIT.usage
  }
}

if (process.argv[1] && realOr(process.argv[1]) === realOr(SELF)) process.exitCode = main(process.argv.slice(2))
