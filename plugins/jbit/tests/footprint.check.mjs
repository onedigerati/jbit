// Checks on the verify skill's footprint script: `node --test plugins/jbit/tests/footprint.check.mjs`.
// `claude plugin test` runs in a sandbox with no file access; these run with Node's own runner, on temp folders.
// Pure parts (parsing, diffing, escaping, capping) are checked on fixed input; the user filters on a fake /proc and an
// injected lstat, so no root or second user is needed; and one end-to-end run plants a temp folder, an ignored file,
// a listening port and a child process, and finds each one.
import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { spawn, spawnSync, execFileSync } from 'node:child_process'
import { createServer } from 'node:net'
import { lstatSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  escapeName, cap, parseProcNetTcp, parseLsofListen, parseLsofCwd, parsePorcelainZ, parseProcStat, inside, diffSnapshots,
  formatDiff, tempEntries, listeningPorts, projectProcesses, main, CAP, EXIT, MAX_COMMAND,
} from '../skills/verify/scripts/footprint.mjs'

const plugin = join(dirname(fileURLToPath(import.meta.url)), '..')
const SCRIPT = join(plugin, 'skills', 'verify', 'scripts', 'footprint.mjs')
const tmp = realpathSync(mkdtempSync(join(tmpdir(), 'jbit-footprint-')))
after(() => rmSync(tmp, { recursive: true, force: true }))
const UID = process.getuid?.() ?? 0
let n = 0
const dir = name => { const d = join(tmp, `${name}-${++n}`); mkdirSync(d, { recursive: true }); return d }

/** A scratch git repo ignoring *.log, with one commit. */
function repo() {
  const d = dir('repo')
  const git = (...a) => execFileSync('git', ['-C', d, ...a], { stdio: 'ignore' })
  git('init', '-q')
  writeFileSync(join(d, '.gitignore'), '*.log\n')
  git('-c', 'user.name=t', '-c', 'user.email=t@t', 'add', '.gitignore')
  git('-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'init')
  return d
}

/** A fake /proc/<pid>: status Uid, stat with ppid and start time, cmdline, and cwd as a symlink. */
function fakeProc(root, { pid, uid = UID, ppid = 1, start = 1000, cwd, cmd = `cmd${pid}` }) {
  const d = join(root, String(pid))
  mkdirSync(d, { recursive: true })
  writeFileSync(join(d, 'status'), `Name:\tx\nUid:\t${uid}\t${uid}\t${uid}\t${uid}\n`)
  writeFileSync(join(d, 'stat'), `${pid} (a (b) c) S ${ppid} ${Array(17).fill(0).join(' ')} ${start} 0 0\n`)
  writeFileSync(join(d, 'cmdline'), cmd.split(' ').join('\0') + '\0')
  symlinkSync(cwd, join(d, 'cwd'))
}
const TCP_HEAD = '  sl  local_address rem_address   st tx_queue rx_queue tr tm->when retrnsmt   uid  timeout inode\n'
const tcpRow = (port, st, uid) => `   0: 0100007F:${port.toString(16).toUpperCase().padStart(4, '0')} 00000000:0000 ${st} 00000000:00000000 00:00000000 00000000  ${uid}        0 1 1 0 100 0 0 10 0\n`

// ---------- pure parts

test('escapeName escapes control characters, newlines, DEL, C1, bidi and line separators, and doubles a backslash', () => {
  assert.equal(escapeName('\x1b[31mred'), '\\x1b[31mred')
  assert.equal(escapeName('a\nb\rc\td'), 'a\\nb\\rc\\td')
  assert.equal(escapeName('\x00\x07\x1f\x7f\x85\x9f'), '\\x00\\x07\\x1f\\x7f\\x85\\x9f')
  assert.equal(escapeName('a\u202eb\u2028c\u2029d\u200be\ufeff'), 'a\\u{202e}b\\u{2028}c\\u{2029}d\\u{200b}e\\u{feff}')
  assert.equal(escapeName('back\\slash'), 'back\\\\slash')
  assert.equal(escapeName('\ud800'), '\\u{d800}')
  assert.equal(escapeName('plain ~!é 日本 -_.'), 'plain ~!é 日本 -_.')
  assert.equal(escapeName(42), '42')
  // nothing below U+0020 or in DEL..U+009F survives
  const all = Array.from({ length: 0xa0 }, (_, i) => String.fromCharCode(i)).join('')
  assert.doesNotMatch(escapeName(all), /[\x00-\x1f\x7f-\x9f]/)
})

test('cap keeps up to n items and then says how many more of the kind', () => {
  const items = k => Array.from({ length: k }, (_, i) => `i${i}`)
  assert.deepEqual(cap(items(0), 50, 'ports'), [])
  assert.deepEqual(cap(items(50), 50, 'ports'), items(50))
  assert.deepEqual(cap(items(51), 50, 'ports'), [...items(50), '… and 1 more ports'])
  assert.deepEqual(cap(items(53), 50, 'temp entries'), [...items(50), '… and 3 more temp entries'])
  assert.equal(CAP, 50)
})

test('parseProcNetTcp keeps listening (0A) rows of the given uid only, as sorted unique ports', () => {
  const text = TCP_HEAD + tcpRow(8080, '0A', 1000) + tcpRow(53, '0A', 989) + tcpRow(9000, '01', 1000) + tcpRow(22, '0A', 1000) + tcpRow(8080, '0A', 1000)
    + '   5: 00000000000000000000000000000000:1F91 00000000000000000000000000000000:0000 0A 00000000:00000000 00:00000000 00000000  1000 0 1\n'
  assert.deepEqual(parseProcNetTcp(text, 1000), [22, 8080, 8081])
  assert.deepEqual(parseProcNetTcp(text, 989), [53])
  assert.deepEqual(parseProcNetTcp(text, 1), [])
  assert.deepEqual(parseProcNetTcp(TCP_HEAD, 1000), [])
})

test('parseLsofListen, parseLsofCwd, parseProcStat and parsePorcelainZ read their formats', () => {
  assert.deepEqual(parseLsofListen('p12\nf5\nn*:8080\nf6\nn127.0.0.1:3000\nn[::1]:3000\nnjunk\n'), [3000, 8080])
  assert.deepEqual(parseLsofCwd('p12\nfcwd\nn/a/b\np13\nfcwd\nn/c d\n'), [{ pid: 12, cwd: '/a/b' }, { pid: 13, cwd: '/c d' }])
  assert.deepEqual(parseProcStat(`7 (we) ird) S 3 ${Array(17).fill(0).join(' ')} 4242 0`), { state: 'S', ppid: 3, start: '4242' })
  assert.deepEqual(parsePorcelainZ('?? new.txt\0!! x.log\0 M tracked\0R  to\0?? from-is-not-new\0?? a\nb\0'), ['new.txt', 'x.log', 'a\nb'])
  assert.ok(inside('/p', '/p') && inside('/p/a', '/p') && !inside('/p-other', '/p') && !inside('/', '/p'))
})

test('diffSnapshots lists only what is new, sorted, never the snap file, and a reused pid with a new start time as new', () => {
  const before = {
    self: { temp: 'snap.json', repo: 'snap.json' },
    temp: ['old'], repo: ['old.log'], ports: [22],
    processes: [{ pid: 5, start: '100', command: 'old' }, { pid: 6, start: '100', command: 'reused' }],
  }
  const after = {
    temp: ['zeta', 'old', 'snap.json', 'alpha'], repo: ['snap.json', 'old.log', 'b.log', 'a.txt'], ports: [9000, 22, 80],
    processes: [{ pid: 6, start: '200', command: 'reused' }, { pid: 5, start: '100', command: 'old' }, { pid: 3, start: '1', command: 'new' }],
  }
  assert.deepEqual(diffSnapshots(before, after), {
    temp: ['alpha', 'zeta'], repo: ['a.txt', 'b.log'], ports: [80, 9000],
    processes: [{ pid: 3, start: '1', command: 'new' }, { pid: 6, start: '200', command: 'reused' }],
  })
  assert.deepEqual(diffSnapshots(after, after), { temp: [], repo: [], ports: [], processes: [] })
  assert.equal(diffSnapshots(before, { ...after, ports: null }).ports, null)
})

test('formatDiff writes one escaped line per item, caps each list at 50 with the rest counted, and a summary', () => {
  const k = (m, f) => Array.from({ length: m }, (_, i) => f(String(i).padStart(2, '0')))
  const lines = formatDiff({
    temp: ['evil\n\x1b[2Jtemp'], repo: ['dir/a\rb'], ports: [8080], processes: [{ pid: 9, start: '1', command: 'sh -c "x\ny"' }],
  })
  assert.deepEqual(lines, ['temp: evil\\n\\x1b[2Jtemp', 'repo: dir/a\\rb', 'port: 8080', 'process: 9 sh -c "x\\ny"',
    'footprint: 4 new (temp 1, repo 1, ports 1, processes 1)'])
  assert.deepEqual(formatDiff({ temp: [], repo: [], ports: [], processes: [] }), ['footprint: nothing new'])
  const long = formatDiff({ temp: [], repo: [], ports: [], processes: [{ pid: 1, start: '1', command: 'x'.repeat(MAX_COMMAND + 5) }] })
  assert.equal(long[0], `process: 1 ${'x'.repeat(MAX_COMMAND)}`)
  assert.deepEqual(formatDiff({ temp: [], repo: [], ports: null, processes: null }), ['ports: not supported here', 'processes: not supported here', 'footprint: nothing new'])

  const big = formatDiff({ temp: k(51, i => `t${i}`), repo: k(50, i => `r${i}`), ports: k(52, Number).map(Number), processes: k(51, i => ({ pid: Number(i), start: '1', command: `c${i}` })) })
  const of = p => big.filter(l => l.startsWith(p))
  assert.equal(of('temp: ').length, 50)
  assert.equal(of('repo: ').length, 50)
  assert.equal(of('port: ').length, 50)
  assert.equal(of('process: ').length, 50)
  assert.equal(of('temp: ').at(-1), 'temp: t49')
  assert.ok(big.includes('… and 1 more temp entries'))
  assert.ok(!big.some(l => /more repo paths/.test(l)), '50 repo paths are not capped')
  assert.ok(big.includes('… and 2 more ports'))
  assert.ok(big.includes('… and 1 more processes'))
  assert.equal(big.at(-1), 'footprint: 204 new (temp 51, repo 50, ports 52, processes 51)')
  assert.equal(big.length, 50 * 4 + 3 + 1)
})

// ---------- the user filters, on injected system parts

test('tempEntries keeps only entries owned by the uid and lists a symlink without following it', () => {
  const t = dir('tmp')
  for (const name of ['mine', 'theirs', 'b']) writeFileSync(join(t, name), '')
  symlinkSync(join(t, 'nowhere'), join(t, 'dangling'))
  const lstat = p => (p.endsWith('/theirs') ? { ...lstatSync(p), uid: UID + 1 } : lstatSync(p))
  assert.deepEqual(tempEntries(t, UID, lstat), ['b', 'dangling', 'mine'])
  assert.deepEqual(tempEntries(t, UID + 1, lstat), ['theirs'])
})

test('projectProcesses keeps the uid\'s processes working inside the project, minus footprint and its parent chain', () => {
  const root = dir('proc')
  const project = dir('project')
  mkdirSync(join(project, 'sub'))
  fakeProc(root, { pid: 100, ppid: 99, cwd: project })              // footprint itself
  fakeProc(root, { pid: 99, ppid: 98, cwd: join(project, 'sub') }) // its parent
  fakeProc(root, { pid: 98, ppid: 1, cwd: '/' })                   // its grandparent
  fakeProc(root, { pid: 50, cwd: join(project, 'sub'), cmd: 'node server.js', start: 777 })
  fakeProc(root, { pid: 51, cwd: project, uid: UID + 1 })          // another user's
  fakeProc(root, { pid: 52, cwd: `${project}-other` })              // a sibling folder, not inside
  fakeProc(root, { pid: 53, cwd: '/' })
  const skip = new Set([100, 99, 98])
  assert.deepEqual(projectProcesses({ platform: 'linux', uid: UID, procRoot: root, project, skip }), [{ pid: 50, start: '777', command: 'node server.js' }])
  assert.deepEqual(projectProcesses({ platform: 'linux', uid: UID + 1, procRoot: root, project, skip }).map(p => p.pid), [51])
  assert.equal(projectProcesses({ platform: 'win32', uid: UID, procRoot: root, project, skip }), null)
})

test('listeningPorts reads tcp and tcp6 under the proc root for the uid, and is null where unsupported', () => {
  const root = dir('proc')
  mkdirSync(join(root, 'net'))
  writeFileSync(join(root, 'net', 'tcp'), TCP_HEAD + tcpRow(3000, '0A', UID) + tcpRow(4000, '0A', UID + 1))
  writeFileSync(join(root, 'net', 'tcp6'), TCP_HEAD + tcpRow(5000, '0A', UID) + tcpRow(3000, '0A', UID))
  assert.deepEqual(listeningPorts({ platform: 'linux', uid: UID, procRoot: root }), [3000, 5000])
  assert.equal(listeningPorts({ platform: 'win32', uid: UID, procRoot: root }), null)
})

// ---------- the CLI, with the system injected

/** A fake system: an empty temp folder and a /proc with net tables and footprint's own process. */
function system(project) {
  const t = dir('tmp')
  const root = dir('proc')
  mkdirSync(join(root, 'net'))
  writeFileSync(join(root, 'net', 'tcp'), TCP_HEAD)
  writeFileSync(join(root, 'net', 'tcp6'), TCP_HEAD)
  fakeProc(root, { pid: 4000, ppid: 3999, cwd: project })
  fakeProc(root, { pid: 3999, ppid: 1, cwd: project })
  return { tmpdir: t, procRoot: root, platform: 'linux', uid: UID, selfPid: 4000 }
}
function cli(argv, io = {}) {
  const out = []
  const err = []
  const code = main(argv, { out: s => out.push(s), err: s => err.push(s), ...io })
  return { code, out, err }
}

test('snap then diff: exit 0 with nothing new, exit 1 listing exactly what appeared after the snap, the snap file never', () => {
  const project = repo()
  const sys = system(project)
  writeFileSync(join(sys.tmpdir, 'before'), '')
  writeFileSync(join(project, 'before.log'), '')
  writeFileSync(join(sys.procRoot, 'net', 'tcp'), TCP_HEAD + tcpRow(1111, '0A', UID))
  fakeProc(sys.procRoot, { pid: 200, cwd: project, start: 5 })
  // the shell that ran snap is in snap's parent chain; it is still there at diff, so not new
  const snapFile = join(sys.tmpdir, 'snap.json')
  assert.equal(cli(['snap', snapFile, '--project', project], sys).code, EXIT.ok)
  // snap's own process is gone; diff runs as a new one from the same shell
  rmSync(join(sys.procRoot, '4000'), { recursive: true })
  const later = { ...sys, selfPid: 4001 }
  fakeProc(sys.procRoot, { pid: 4001, ppid: 3999, cwd: project })
  assert.deepEqual(cli(['diff', snapFile, '--project', project], later).out, ['footprint: nothing new'])
  assert.equal(cli(['diff', snapFile, '--project', project], later).code, EXIT.ok)

  writeFileSync(join(sys.tmpdir, 'after'), '')
  writeFileSync(join(project, 'after.log'), '')
  mkdirSync(join(project, 'new'))
  writeFileSync(join(project, 'new', 'untracked.txt'), '')
  writeFileSync(join(sys.procRoot, 'net', 'tcp6'), TCP_HEAD + tcpRow(2222, '0A', UID) + tcpRow(3333, '0A', UID + 1))
  fakeProc(sys.procRoot, { pid: 201, cwd: join(project, 'new'), cmd: 'sleep 30', start: 9 })
  fakeProc(sys.procRoot, { pid: 202, cwd: project, uid: UID + 1, cmd: 'theirs' })
  rmSync(join(sys.procRoot, '200'), { recursive: true })
  fakeProc(sys.procRoot, { pid: 200, cwd: project, start: 6, cmd: 'reused' }) // same pid, new start time
  const r = cli(['diff', snapFile, '--project', project], later)
  assert.equal(r.code, EXIT.found)
  assert.deepEqual(r.out, [
    'temp: after',
    'repo: after.log',
    'repo: new/untracked.txt',
    'port: 2222',
    'process: 200 reused',
    'process: 201 sleep 30',
    'footprint: 6 new (temp 1, repo 2, ports 1, processes 2)',
  ])
})

test('a snap file kept inside the project or the temp folder is never new', () => {
  const project = repo()
  const sys = system(project)
  for (const snapFile of [join(project, 'snap.json'), join(sys.tmpdir, 'snap.json')]) {
    assert.equal(cli(['snap', snapFile, '--project', project], sys).code, EXIT.ok)
    assert.deepEqual(cli(['diff', snapFile, '--project', project], sys).out, ['footprint: nothing new'], snapFile)
    rmSync(snapFile)
  }
})

test('diff caps each list at 50 and escapes names straight from the temp folder', () => {
  const project = repo()
  const sys = system(project)
  const snapFile = join(tmp, `snap-${++n}.json`)
  assert.equal(cli(['snap', snapFile, '--project', project], sys).code, EXIT.ok)
  for (let i = 0; i < 52; i++) writeFileSync(join(sys.tmpdir, `f${String(i).padStart(2, '0')}`), '')
  writeFileSync(join(sys.tmpdir, 'x\n\x1b[31my'), '')
  for (let i = 0; i < 50; i++) writeFileSync(join(project, `r${String(i).padStart(2, '0')}.log`), '')
  const r = cli(['diff', snapFile, '--project', project], sys)
  assert.equal(r.code, EXIT.found)
  assert.equal(r.out.filter(l => l.startsWith('temp: ')).length, 50)
  assert.equal(r.out.filter(l => l.startsWith('repo: ')).length, 50)
  assert.ok(r.out.includes('… and 3 more temp entries'))
  assert.ok(!r.out.some(l => l.includes('more repo paths')))
  for (const l of r.out) assert.doesNotMatch(l, /[\x00-\x1f\x7f]/)
  // sorted: f00..f49 shown, f50, f51 and the escaped name counted
  assert.equal(r.out[0], 'temp: f00')
  assert.equal(r.out[49], 'temp: f49')
})

test('only the user\'s temp entries are listed by the CLI', () => {
  const project = repo()
  const sys = system(project)
  const lstat = p => (p.includes('theirs') ? { ...lstatSync(p), uid: UID + 1 } : lstatSync(p))
  const snapFile = join(tmp, `snap-${++n}.json`)
  cli(['snap', snapFile, '--project', project], { ...sys, lstat })
  writeFileSync(join(sys.tmpdir, 'theirs'), '')
  writeFileSync(join(sys.tmpdir, 'mine'), '')
  assert.deepEqual(cli(['diff', snapFile, '--project', project], { ...sys, lstat }).out, ['temp: mine', 'footprint: 1 new (temp 1, repo 0, ports 0, processes 0)'])
})

test('where ports and processes are not supported it says so and keeps going', () => {
  const project = repo()
  const sys = { ...system(project), platform: 'win32' }
  const snapFile = join(tmp, `snap-${++n}.json`)
  assert.equal(cli(['snap', snapFile, '--project', project], sys).code, EXIT.ok)
  writeFileSync(join(sys.tmpdir, 'new'), '')
  const r = cli(['diff', snapFile, '--project', project], sys)
  assert.equal(r.code, EXIT.found)
  assert.deepEqual(r.out, ['temp: new', 'ports: not supported here', 'processes: not supported here', 'footprint: 1 new (temp 1, repo 0, ports 0, processes 0)'])
})

test('usage and read errors exit 2; --help explains snap and diff', () => {
  const project = repo()
  const sys = system(project)
  const bad = join(tmp, `bad-${++n}.json`)
  writeFileSync(bad, '{"version":1}')
  const notJson = join(tmp, `nj-${++n}.json`)
  writeFileSync(notJson, 'nope')
  for (const argv of [[], ['snap'], ['diff'], ['frob', 'x'], ['diff', join(tmp, 'missing.json'), '--project', project], ['diff', bad, '--project', project],
    ['diff', notJson, '--project', project], ['snap', 'x', '--project'], ['snap', 'x', '--bogus'], ['snap', 'x', 'y', '--project', project],
    ['snap', join(tmp, 'x.json'), '--project', join(tmp, 'no-such-dir')], ['snap', join(tmp, 'no', 'dir', 'x.json'), '--project', project]]) {
    const r = cli(argv, sys)
    assert.equal(r.code, EXIT.usage, `${JSON.stringify(argv)} → ${r.code}`)
    assert.ok(r.err.length > 0, `${JSON.stringify(argv)} says nothing`)
  }
  // outside a git work tree with no --project
  assert.equal(cli(['snap', join(tmp, 'x.json')], { ...sys, cwd: dir('plain') }).code, EXIT.usage)
  // a snap from one project is refused for another
  const other = repo()
  const snapFile = join(tmp, `snap-${++n}.json`)
  cli(['snap', snapFile, '--project', project], sys)
  assert.equal(cli(['diff', snapFile, '--project', other], sys).code, EXIT.usage)

  const help = spawnSync(process.execPath, [SCRIPT, '--help'], { encoding: 'utf8' })
  assert.equal(help.status, 0)
  for (const words of ['snap <file> [--project <dir>]', 'diff <file> [--project <dir>]', 'the git top level of the current directory', 'ports: not supported here',
    'Exit codes: 0 nothing new; 1 something new; 2']) assert.ok(help.stdout.includes(words), `--help lacks: ${words}`)
})

// ---------- end to end, on this machine

const real = ['linux', 'darwin'].includes(process.platform)
test('end to end: a temp folder, an ignored file, a listening port and a child process made after the snap are listed, earlier ones not', { skip: !real && 'ports and processes are read on Linux and macOS only' }, async t => {
  const project = repo()
  const snapDir = dir('snaps')
  const snapFile = join(snapDir, 'snap.json')
  const children = []
  const servers = []
  const temps = []
  t.after(() => {
    for (const c of children) c.kill('SIGKILL')
    for (const s of servers) s.close()
    for (const d of temps) rmSync(d, { recursive: true, force: true })
  })
  const listen = () => new Promise(ok => { const s = createServer().listen(0, '127.0.0.1', () => { servers.push(s); ok(s.address().port) }) })
  const child = () => new Promise((ok, no) => {
    const c = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1e5)', 'footprint-e2e'], { cwd: project, stdio: 'ignore' })
    children.push(c)
    c.on('spawn', () => setTimeout(() => ok(c.pid), 200)).on('error', no)
  })
  const fp = (...args) => spawnSync(process.execPath, [SCRIPT, ...args], { cwd: project, encoding: 'utf8' }) // --project defaults to the git top level

  // there before the snap
  const oldTemp = mkdtempSync(join(tmpdir(), 'jbit-fp-old-'))
  temps.push(oldTemp)
  writeFileSync(join(project, 'old.log'), '')
  const oldPort = await listen()
  const oldPid = await child()
  const s = fp('snap', snapFile)
  assert.equal(s.status, 0, s.stderr)

  // made after it
  const newTemp = mkdtempSync(join(tmpdir(), 'jbit-fp-new-'))
  temps.push(newTemp)
  writeFileSync(join(project, 'new.log'), '')
  const newPort = await listen()
  const newPid = await child()

  const d = fp('diff', snapFile)
  assert.equal(d.status, 1, d.stdout + d.stderr)
  const lines = d.stdout.trimEnd().split('\n')
  assert.ok(lines.includes(`temp: ${newTemp.split('/').pop()}`), d.stdout)
  assert.ok(lines.includes('repo: new.log'), d.stdout)
  assert.ok(lines.includes(`port: ${newPort}`), d.stdout)
  assert.ok(lines.some(l => l.startsWith(`process: ${newPid} `) && l.includes('footprint-e2e')), d.stdout)
  assert.ok(!lines.includes(`temp: ${oldTemp.split('/').pop()}`), 'an earlier temp folder is listed')
  assert.ok(!lines.includes('repo: old.log'), 'an earlier ignored file is listed')
  assert.ok(!lines.includes(`port: ${oldPort}`), 'an earlier port is listed')
  assert.ok(!lines.some(l => l.startsWith(`process: ${oldPid} `)), 'an earlier process is listed')
  assert.ok(!lines.some(l => l.includes('snap.json')), 'the snap file is listed')
  assert.ok(lines.filter(l => l.startsWith('process: ')).every(l => !l.includes(SCRIPT)), 'footprint lists itself')
  assert.match(lines.at(-1), /^footprint: \d+ new \(/)

  // only the user's own temp entries were recorded
  const snap = JSON.parse(readFileSync(snapFile, 'utf8'))
  for (const name of snap.temp) {
    let st
    try { st = lstatSync(join(tmpdir(), name)) } catch { continue }
    assert.equal(st.uid, UID, `${name} isn't the user's`)
  }
})
