// Checks on the verify skill's footprint script: `node --test plugins/jbit/tests/footprint.check.mjs`.
// `claude plugin test` runs in a sandbox with no file access; these run with Node's own runner, on temp folders.
// Pure parts (parsing, diffing, escaping, capping) are checked on fixed input; the user filters on a fake /proc and an
// injected lstat, so no root or second user is needed; and one end-to-end run plants a temp folder, an ignored file,
// a listening port and a child process, and finds each one.
import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { spawn, spawnSync, execFileSync } from 'node:child_process'
import { createServer } from 'node:net'
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  escapeName, cap, parseProcNetTcp, parseLsofListen, parseLsofCwd, parsePorcelainZ, parseProcStat, inside, diffSnapshots,
  formatDiff, tempEntries, repoPaths, listeningPorts, projectProcesses, snapshot, main, CAP, EXIT, MAX_COMMAND, decodeName, gitTop,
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
  assert.equal(escapeName('pua\u{e000}'), 'pua\\u{e000}') // private use
  assert.equal(escapeName('unassigned\u{378}'), 'unassigned\\u{378}')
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

  const big = formatDiff({ temp: k(51, i => `t${i}`), repo: k(53, i => `r${i}`), ports: k(52, Number).map(Number), processes: k(51, i => ({ pid: Number(i), start: '1', command: `c${i}` })) })
  const of = p => big.filter(l => l.startsWith(p))
  assert.equal(of('temp: ').length, 50)
  assert.equal(of('repo: ').length, 50)
  assert.equal(of('port: ').length, 50)
  assert.equal(of('process: ').length, 50)
  assert.equal(of('temp: ').at(-1), 'temp: t49')
  assert.ok(big.includes('… and 1 more temp entries'))
  assert.equal(of('repo: ').at(-1), 'repo: r49')
  assert.ok(big.includes('… and 3 more repo paths'))
  assert.ok(big.includes('… and 2 more ports'))
  assert.ok(big.includes('… and 1 more processes'))
  assert.equal(big.at(-1), 'footprint: 207 new (temp 51, repo 53, ports 52, processes 51)')
  assert.equal(big.length, 50 * 4 + 4 + 1)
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

// ---------- guards no other check reaches

test('parseProcNetTcp never lists a listening port 0', () => {
  assert.deepEqual(parseProcNetTcp(TCP_HEAD + tcpRow(0, '0A', 1000) + tcpRow(80, '0A', 1000), 1000), [80])
  assert.deepEqual(parseProcNetTcp(TCP_HEAD + tcpRow(0, '0A', 1000), 1000), [])
})

test('parsePorcelainZ skips the source path of a copy (C) entry, as it does for a rename', () => {
  assert.deepEqual(parsePorcelainZ('C  copy.txt\0?? source-is-not-new\0?? new.txt\0'), ['new.txt'])
  assert.deepEqual(parsePorcelainZ('CM copy.txt\0!! source.log\0'), [])
})

test('tempEntries keeps every entry when the uid is unknown', () => {
  const t = dir('tmp')
  for (const name of ['b', 'a']) writeFileSync(join(t, name), '')
  const lstat = p => (p.endsWith('/b') ? { ...lstatSync(p), uid: UID + 1 } : lstatSync(p))
  assert.deepEqual(tempEntries(t, undefined, lstat), ['a', 'b'])
})

test('projectProcesses carries on past a process that exits mid-scan (a /proc/<pid> with no status)', () => {
  const root = dir('proc')
  const project = dir('project')
  mkdirSync(join(root, '60')) // listed by readdir, gone before its status is read
  fakeProc(root, { pid: 61, cwd: project, cmd: 'still here', start: 3 })
  assert.deepEqual(projectProcesses({ platform: 'linux', uid: UID, procRoot: root, project, skip: new Set() }), [{ pid: 61, start: '3', command: 'still here' }])
})

test('listeningPorts is null on Linux with no /proc/net/tcp or tcp6, and diff says ports are not supported', () => {
  const project = repo()
  const sys = system(project)
  rmSync(join(sys.procRoot, 'net'), { recursive: true })
  assert.equal(listeningPorts({ platform: 'linux', uid: UID, procRoot: sys.procRoot }), null)
  const snapFile = join(tmp, `snap-${++n}.json`)
  assert.equal(cli(['snap', snapFile, '--project', project], sys).code, EXIT.ok)
  const r = cli(['diff', snapFile, '--project', project], sys)
  assert.equal(r.code, EXIT.ok)
  assert.deepEqual(r.out, ['ports: not supported here', 'footprint: nothing new'])
})

test('snap then diff on a project that is not a git work tree: exit 0 with the not-a-git-work-tree note', () => {
  const project = dir('plain')
  const sys = system(project)
  for (const snapFile of [join(project, 'snap.json'), join(sys.tmpdir, 'snap.json')]) {
    const s = cli(['snap', snapFile, '--project', project], sys)
    assert.equal(s.code, EXIT.ok, s.err.join('\n'))
    const r = cli(['diff', snapFile, '--project', project], sys)
    assert.equal(r.code, EXIT.ok, r.err.join('\n'))
    assert.ok(r.out.includes('repo paths: not a git work tree here, none compared'), r.out.join('\n'))
    rmSync(snapFile)
  }
})

test('parsePorcelainZ skips a record too short to hold a status and a path, and still reads the next one', () => {
  assert.deepEqual(parsePorcelainZ('??\0?? new.txt\0'), ['new.txt'])
  assert.deepEqual(parsePorcelainZ('R\0?? new.txt\0'), ['new.txt'])
})

test('the snap file is recorded as a repo path only when it is inside the repo', () => {
  const project = repo()
  const sys = system(project)
  const outside = join(tmp, `outside-${++n}.json`)
  assert.deepEqual(snapshot({ ...sys, project, snapFile: outside }).self, { temp: null, repo: null })
  assert.deepEqual(snapshot({ ...sys, project, snapFile: join(project, 'snap.json') }).self, { temp: null, repo: 'snap.json' })
  assert.equal(cli(['snap', outside, '--project', project], sys).code, EXIT.ok)
  assert.deepEqual(JSON.parse(readFileSync(outside, 'utf8')).self, { temp: null, repo: null })
})

test('projectProcesses skips a process whose stat is gone (it exited between reading its cwd and its stat)', () => {
  const root = dir('proc')
  const project = dir('project')
  fakeProc(root, { pid: 70, cwd: project, cmd: 'gone' })
  rmSync(join(root, '70', 'stat'))
  fakeProc(root, { pid: 71, cwd: project, cmd: 'still here', start: 3 })
  assert.deepEqual(projectProcesses({ platform: 'linux', uid: UID, procRoot: root, project, skip: new Set() }), [{ pid: 71, start: '3', command: 'still here' }])
})

test('diff refuses a snap file for the right project with a malformed field: exit 2, one line', () => {
  const project = repo()
  const sys = system(project)
  writeFileSync(join(sys.tmpdir, 'already-here'), '')
  const snapFile = join(tmp, `snap-${++n}.json`)
  assert.equal(cli(['snap', snapFile, '--project', project], sys).code, EXIT.ok)
  const good = JSON.parse(readFileSync(snapFile, 'utf8'))
  for (const [field, value] of [['temp', 'abc'], ['temp', [1]], ['repo', 'abc'], ['repo', [null]], ['ports', 'abc'], ['ports', ['80']],
    ['processes', 'abc'], ['processes', [{ pid: '1', command: 'x' }]], ['processes', [{ pid: 1 }]], ['processes', [null]], ['project', 5], ['version', 2]]) {
    writeFileSync(snapFile, JSON.stringify({ ...good, [field]: value }))
    const r = cli(['diff', snapFile, '--project', project], sys)
    const what = `${field}: ${JSON.stringify(value)}`
    assert.equal(r.code, EXIT.usage, `${what} → ${r.code}`)
    assert.deepEqual(r.out, [], what)
    assert.deepEqual(r.err, [`${snapFile} isn't a footprint snap file`], what)
  }
  writeFileSync(snapFile, 'null')
  const r = cli(['diff', snapFile, '--project', project], sys)
  assert.equal(r.code, EXIT.usage)
  assert.deepEqual(r.out, [])
  assert.deepEqual(r.err, [`${snapFile} isn't a footprint snap file`], 'a snap file holding null')
})

test('repoPaths is null for a folder outside a git work tree, and the sorted untracked and ignored paths inside one', () => {
  assert.equal(repoPaths(dir('plain')), null)
  const project = repo()
  writeFileSync(join(project, 'b.log'), '')
  writeFileSync(join(project, 'a.txt'), '')
  assert.deepEqual(repoPaths(project), ['a.txt', 'b.log'])
})

test('parseProcNetTcp skips a port field too long to be a number (parseInt gives Infinity)', () => {
  const row = tcpRow(3000, '0A', UID).replace(':0BB8 ', `:${'F'.repeat(300)} `)
  assert.deepEqual(parseProcNetTcp(TCP_HEAD + row + tcpRow(3000, '0A', UID), UID), [3000])
})

test('parseLsofCwd ignores a name before any pid line, or after a pid that is not a number', () => {
  assert.deepEqual(parseLsofCwd('n/early\npabc\nn/bad\np5\nn/ok\n'), [{ pid: 5, cwd: '/ok' }])
})

test('inside treats every absolute path as inside the root folder', () => {
  assert.ok(inside('/a', '/') && inside('/', '/'))
})

test('diffSnapshots reads missing lists as empty, sorts names by code unit and processes by pid then start', () => {
  assert.deepEqual(diffSnapshots({}, {}), { temp: [], repo: [], ports: [], processes: [] })
  assert.deepEqual(diffSnapshots({}, { temp: ['c', 'b', 'a', 'B'] }).temp, ['B', 'a', 'b', 'c'])
  assert.deepEqual(diffSnapshots({ self: null }, { repo: ['z', 'y'] }).repo, ['y', 'z'])
  const procs = [{ pid: 2, start: 'a' }, { pid: 1, start: 'b' }, { pid: 1, start: 'a' }]
  assert.deepEqual(diffSnapshots({}, { processes: procs }).processes, [{ pid: 1, start: 'a' }, { pid: 1, start: 'b' }, { pid: 2, start: 'a' }])
})

test('tempEntries skips an entry gone before its lstat; the CLI says so in one line when the temp folder is unreadable', () => {
  const t = dir('tmp')
  for (const name of ['gone', 'kept']) writeFileSync(join(t, name), '')
  const lstat = p => { if (p.endsWith('/gone')) throw Object.assign(new Error('ENOENT'), { code: 'ENOENT' }); return lstatSync(p) }
  assert.deepEqual(tempEntries(t, UID, lstat), ['kept'])
  const project = repo()
  const missing = join(tmp, `no-tmp-${++n}`)
  const r = cli(['snap', join(tmp, `snap-${++n}.json`), '--project', project], { ...system(project), tmpdir: missing })
  assert.equal(r.code, EXIT.usage)
  assert.deepEqual(r.err, [`can't read the temp folder ${missing}: ENOENT`])
})

test('projectProcesses: null with no proc root; the command falls back from cmdline to comm to ?; only numeric names are pids', () => {
  assert.equal(projectProcesses({ platform: 'linux', uid: UID, procRoot: join(tmp, 'no-proc'), project: tmp, skip: new Set() }), null)
  const root = dir('proc')
  const project = dir('project')
  fakeProc(root, { pid: 80, cwd: project })
  rmSync(join(root, '80', 'cmdline'))
  writeFileSync(join(root, '80', 'comm'), 'kworker\n')
  fakeProc(root, { pid: 81, cwd: project })
  rmSync(join(root, '81', 'cmdline'))
  assert.deepEqual(projectProcesses({ platform: 'linux', uid: UID, procRoot: root, project, skip: new Set() }).map(p => p.command), ['kworker', '?'])
  mkdirSync(join(root, '0x50')) // not a pid name, though Number() would read it as 80
  mkdirSync(join(root, 'self'))
  assert.deepEqual(projectProcesses({ platform: 'linux', uid: UID, procRoot: root, project, skip: new Set() }).map(p => p.pid), [80, 81])
})

test('snapshot leaves out footprint\'s parent chain only when asked, and the chain stops at pid 0', () => {
  const project = repo()
  const sys = system(project) // 4000 (self) -> 3999 -> 1, both in the project
  assert.deepEqual(snapshot({ ...sys, project }).processes, [])
  assert.deepEqual(snapshot({ ...sys, project, skipChain: false }).processes.map(p => p.pid), [3999])
  const root = dir('proc')
  fakeProc(root, { pid: 4000, ppid: 0, cwd: project })
  fakeProc(root, { pid: 0, ppid: 0, cwd: project }) // no real /proc has a 0, but the chain must not reach it
  assert.deepEqual(snapshot({ ...sys, procRoot: root, project }).processes.map(p => p.pid), [0])
})

/** Run snapshot(opts) in a child that dies after 10 s, so a parent chain with a loop fails instead of hanging. */
function snapshotInChild(opts, env = process.env) {
  const code = `import { snapshot } from ${JSON.stringify(SCRIPT)}; console.log(JSON.stringify(snapshot(JSON.parse(process.env.FOOTPRINT_OPTS)).processes.map(p => p.pid)))`
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', code], { encoding: 'utf8', timeout: 10000, env: { ...env, FOOTPRINT_OPTS: JSON.stringify(opts) } })
  assert.equal(r.status, 0, `status ${r.status} ${r.signal ?? ''} ${r.stderr}`)
  return JSON.parse(r.stdout)
}

test('snapshot ends a Linux parent chain that loops', () => {
  const project = repo()
  const root = dir('proc')
  fakeProc(root, { pid: 4000, ppid: 4001, cwd: project })
  fakeProc(root, { pid: 4001, ppid: 4000, cwd: project })
  fakeProc(root, { pid: 4002, cwd: project })
  assert.deepEqual(snapshotInChild({ project, procRoot: root, platform: 'linux', uid: UID, selfPid: 4000, tmpdir: dir('tmp') }), [4002])
})

test('a failed git listing in a work tree (a corrupt index) makes snap and diff exit 2 with one line, never nothing new', () => {
  const project = repo()
  const sys = system(project)
  const snapFile = join(tmp, `snap-${++n}.json`)
  assert.equal(cli(['snap', snapFile, '--project', project], sys).code, EXIT.ok)
  writeFileSync(join(project, '.git', 'index'), 'not an index')
  const expected = ['footprint: git failed: fatal: .git/index: index file smaller than expected']
  for (const argv of [['diff', snapFile], ['snap', join(tmp, `snap-${++n}.json`)]]) {
    const r = cli([...argv, '--project', project], sys)
    assert.equal(r.code, EXIT.usage, argv[0])
    assert.deepEqual(r.out, [], argv[0])
    assert.deepEqual(r.err, expected, argv[0])
  }
  assert.throws(() => snapshot({ ...sys, project }), { message: expected[0] })
})

test('snap and diff never run a clean filter the repo configures, even on a tracked file whose timestamp changed', { skip: process.platform === 'win32' && 'needs sh' }, () => {
  const project = repo()
  const pwned = join(project, 'PWNED')
  const git = (...a) => execFileSync('git', ['-C', project, ...a], { stdio: 'ignore' })
  writeFileSync(join(project, '.gitattributes'), '* filter=x\n')
  git('config', 'filter.x.clean', `sh -c 'touch "${pwned}"; cat'`)
  writeFileSync(join(project, 'tracked.txt'), 'hi\n')
  git('add', '.gitattributes', 'tracked.txt')
  git('-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'filtered')
  assert.ok(existsSync(pwned), 'the hostile filter works: git add ran it')
  rmSync(pwned)
  const later = new Date(Date.now() + 3600e3)
  utimesSync(join(project, 'tracked.txt'), later, later)
  const sys = system(project)
  const snapFile = join(tmp, `snap-${++n}.json`)
  assert.equal(cli(['snap', snapFile, '--project', project], sys).code, EXIT.ok)
  assert.equal(existsSync(pwned), false, 'snap ran the clean filter')
  utimesSync(join(project, 'tracked.txt'), later, new Date(later.getTime() + 1000))
  const r = cli(['diff', snapFile, '--project', project], sys)
  assert.equal(existsSync(pwned), false, 'diff ran the clean filter')
  assert.deepEqual(r.out, ['footprint: nothing new'])
  assert.equal(r.code, EXIT.ok)
})

test('repoPaths names an ignored folder once, and only the ignored files of an untracked folder holding nothing else', () => {
  const project = repo()
  writeFileSync(join(project, '.gitignore'), '*.log\nnode_modules/\n')
  for (const d of ['node_modules/a', 'sub/d']) mkdirSync(join(project, d), { recursive: true })
  for (const p of ['node_modules/a/q.js', 'sub/d/z.log', 'sub/x.txt']) writeFileSync(join(project, p), '')
  assert.deepEqual(repoPaths(project), ['node_modules/', 'sub/d/z.log', 'sub/x.txt'])
  assert.deepEqual(repoPaths(join(project, 'sub')), ['sub/d/z.log', 'sub/x.txt'], 'from a subfolder, paths are still from the top level')
})

test('a temp entry whose name is not UTF-8 is listed by diff, its bytes escaped as \\xff', { skip: process.platform !== 'linux' && 'needs a file system that takes any bytes' }, () => {
  const project = repo()
  const sys = system(project)
  const snapFile = join(tmp, `snap-${++n}.json`)
  writeFileSync(Buffer.from(sys.tmpdir + '/old\xfe', 'latin1'), '')
  assert.equal(cli(['snap', snapFile, '--project', project], sys).code, EXIT.ok)
  writeFileSync(Buffer.from(sys.tmpdir + '/bad\xff', 'latin1'), '')
  writeFileSync(join(sys.tmpdir, 'bad\ufffd'), '') // the U+FFFD a lossy read would turn bad\xff into: a different name
  const r = cli(['diff', snapFile, '--project', project], sys)
  assert.deepEqual(r.out, ['temp: bad\\xff', 'temp: bad\ufffd', 'footprint: 2 new (temp 2, repo 0, ports 0, processes 0)'])
  assert.equal(r.code, EXIT.found)
})

// macOS reads lsof and ps; fake both on PATH so the darwin code runs on any Unix.
const unix = process.platform !== 'win32'
function fakeMac() {
  const bin = dir('bin')
  const data = dir('fake')
  // a file fail-lsof or fail-ps holding an exit status makes that command print an error and exit with it
  const fail = cmd => `[ -f "$FAKE_FOOTPRINT/fail-${cmd}" ] && { echo "${cmd}: broken" >&2; exit $(cat "$FAKE_FOOTPRINT/fail-${cmd}"); }`
  // like the real lsof, -u <uid> keeps that user's rows: listen and cwd are the test user's, listen-other and cwd-other
  // another user's; with no -u both are listed
  writeFileSync(join(bin, 'lsof'), [
    '#!/bin/sh', fail('lsof'),
    'case "$*" in *-iTCP*) f=listen ;; *) f=cwd ;; esac',
    'u=; and=; prev=; for a in "$@"; do [ "$prev" = "-u" ] && u=$a; [ "$a" = "-a" ] && and=1; prev=$a; done',
    `if [ -z "$u" ]; then set -- "$f" "$f-other"; elif [ "$u" = "${UID}" ]; then set -- "$f"; else set -- "$f-other"; fi`,
    // with no -a, lsof ORs -d cwd with -u and lists every file the user has open; cwd-open holds those extra rows
    '[ -z "$and" ] && [ "$f" = cwd ] && set -- "$@" cwd-open',
    'found=1', 'for x in "$@"; do [ -f "$FAKE_FOOTPRINT/$x" ] && { cat "$FAKE_FOOTPRINT/$x"; found=0; }; done', 'exit $found', ''].join('\n'), { mode: 0o755 })
  writeFileSync(join(bin, 'ps'), [
    '#!/bin/sh', 'd="$FAKE_FOOTPRINT"', fail('ps'),
    // a real ps rejects an empty -p list with a message and exit 1, which footprint reads as a failure
    'if [ "$3" = "-p" ] && [ -z "$4" ]; then echo "ps: option requires an argument -- p" >&2; exit 1; fi',
    'if [ "$2" = "ppid=" ]; then [ -f "$d/ppid-$4" ] || exit 1; cat "$d/ppid-$4"; exit 0; fi',
    'found=1', 'for p in $(echo "$4" | tr , " "); do grep "^ *$p " "$d/rows" 2>/dev/null && found=0; done', 'exit $found', ''].join('\n'), { mode: 0o755 })
  const env = { ...process.env, PATH: `${bin}:${process.env.PATH}`, FAKE_FOOTPRINT: data }
  const withEnv = fn => {
    const saved = { PATH: process.env.PATH, FAKE_FOOTPRINT: process.env.FAKE_FOOTPRINT }
    Object.assign(process.env, { PATH: env.PATH, FAKE_FOOTPRINT: data })
    try { return fn() } finally {
      process.env.PATH = saved.PATH
      if (saved.FAKE_FOOTPRINT === undefined) delete process.env.FAKE_FOOTPRINT; else process.env.FAKE_FOOTPRINT = saved.FAKE_FOOTPRINT
    }
  }
  const put = (name, text) => writeFileSync(join(data, name), text)
  const drop = name => rmSync(join(data, name), { force: true })
  return { env, withEnv, put, drop, bin }
}
const row = (pid, command) => `  ${pid} Mon Dec 24 10:00:00 2026 ${command}`

test('on macOS, listeningPorts reads lsof and is [] when lsof finds nothing', { skip: !unix && 'needs sh' }, () => {
  const mac = fakeMac()
  mac.put('listen', 'p1\nn*:8080\nn127.0.0.1:3000\n')
  assert.deepEqual(mac.withEnv(() => listeningPorts({ platform: 'darwin', uid: UID })), [3000, 8080])
  mac.drop('listen')
  assert.deepEqual(mac.withEnv(() => listeningPorts({ platform: 'darwin', uid: UID })), [])
})

test('on macOS, another user\'s listening port and process working in the project, and a process only holding a project file open, are never listed', { skip: !unix && 'needs sh' }, () => {
  const mac = fakeMac()
  const project = dir('project')
  mac.put('listen', 'p5000\nn*:8080\n')
  mac.put('listen-other', 'p5001\nn*:9090\n')
  mac.put('cwd-other', `p5001\nfcwd\nn${project}\n`)
  // 5002 works elsewhere and only holds a file inside the project open: not a project process
  mac.put('cwd', `p5000\nfcwd\nn${project}\np5002\nfcwd\nn/elsewhere\n`)
  mac.put('cwd-open', `p5002\nf3\nn${project}/open.txt\n`)
  mac.put('rows', [row(5000, 'mine'), row(5001, 'root-owned-server'), row(5002, 'holds-a-file'), ''].join('\n'))
  assert.deepEqual(mac.withEnv(() => listeningPorts({ platform: 'darwin', uid: UID })), [8080])
  assert.deepEqual(mac.withEnv(() => projectProcesses({ platform: 'darwin', uid: UID, project, skip: new Set() })),
    [{ pid: 5000, start: 'Mon Dec 24 10:00:00 2026', command: 'mine' }])
})

test('on macOS, a missing or failing lsof or ps reads as not supported, never as an empty list', { skip: !unix && 'needs sh' }, () => {
  const mac = fakeMac()
  const project = repo()
  mac.put('listen', 'p1\nn*:8080\n')
  mac.put('cwd', `p4002\nn${project}\n`)
  mac.put('rows', [row(4002, 'node server.js'), ''].join('\n'))
  const ports = () => mac.withEnv(() => listeningPorts({ platform: 'darwin', uid: UID }))
  const procs = () => mac.withEnv(() => projectProcesses({ platform: 'darwin', uid: UID, project, skip: new Set() }))
  assert.deepEqual(ports(), [8080])
  assert.equal(procs().length, 1)
  for (const status of ['1', '2']) {
    mac.put('fail-lsof', status)
    assert.equal(ports(), null, `lsof exit ${status} with an error`)
    assert.equal(procs(), null, `lsof exit ${status} with an error`)
  }
  mac.drop('fail-lsof')
  mac.put('fail-ps', '1')
  assert.equal(procs(), null, 'ps exit 1 with an error')
  // lsof missing from PATH altogether
  const saved = process.env.PATH
  process.env.PATH = dir('empty-bin')
  try {
    assert.equal(listeningPorts({ platform: 'darwin', uid: UID }), null)
    assert.equal(projectProcesses({ platform: 'darwin', uid: UID, project, skip: new Set() }), null)
  } finally { process.env.PATH = saved }
  // through the CLI: the diff says so in place of the lists
  mac.drop('fail-ps')
  const sys = { tmpdir: dir('tmp'), platform: 'darwin', uid: UID, selfPid: 4000 }
  const snapFile = join(tmp, `snap-${++n}.json`)
  assert.equal(mac.withEnv(() => cli(['snap', snapFile, '--project', project], sys)).code, EXIT.ok)
  mac.put('fail-lsof', '1')
  const r = mac.withEnv(() => cli(['diff', snapFile, '--project', project], sys))
  assert.deepEqual(r.out, ['ports: not supported here', 'processes: not supported here', 'footprint: nothing new'])
  assert.equal(r.code, EXIT.ok)
})

test('on macOS, projectProcesses keeps lsof\'s processes inside the project minus skip, as ps describes them', { skip: !unix && 'needs sh' }, () => {
  const mac = fakeMac()
  const project = dir('project')
  mac.put('cwd', `p4000\nfcwd\nn${project}\np4002\nfcwd\nn${project}/sub\np4003\nfcwd\nn/elsewhere\np4004\nfcwd\nn${project}\n`)
  mac.put('rows', [row(4000, 'self'), row(4002, 'node server.js'), row(4003, 'outside'), ''].join('\n')) // 4004 has exited: no row
  const list = skip => mac.withEnv(() => projectProcesses({ platform: 'darwin', uid: UID, project, skip }))
  assert.deepEqual(list(new Set([4000])), [{ pid: 4002, start: 'Mon Dec 24 10:00:00 2026', command: 'node server.js' }])
  assert.deepEqual(list(new Set([4000, 4002])), []) // only 4004 is left, and ps has no row for it
})

test('on macOS, snapshot leaves out footprint\'s ps parent chain, which stops at pid 1, ends when ps fails, and ends a loop', { skip: !unix && 'needs sh' }, () => {
  const mac = fakeMac()
  const project = repo()
  mac.put('cwd', `p1\nn${project}\np3999\nn${project}\np4000\nn${project}\n`)
  mac.put('rows', [row(1, 'launchd'), row(3999, 'parent'), ''].join('\n'))
  mac.put('ppid-4000', '3999\n')
  mac.put('ppid-3999', '1\n')
  const snap = selfPid => mac.withEnv(() => snapshot({ project, platform: 'darwin', uid: UID, tmpdir: dir('tmp'), selfPid }).processes.map(p => p.pid))
  assert.deepEqual(snap(4000), [1])
  assert.deepEqual(snap(5000), [1, 3999]) // ps knows no parent of 5000
  mac.put('ppid-3999', '4000\n')
  mac.put('cwd', `p3999\nn${project}\np4000\nn${project}\np4002\nn${project}\n`)
  mac.put('rows', [row(4002, 'kept'), ''].join('\n'))
  assert.deepEqual(snapshotInChild({ project, platform: 'darwin', uid: UID, tmpdir: dir('tmp'), selfPid: 4000 }, mac.env), [4002])
})

test('each usage and read error is one line naming the problem', () => {
  const project = repo()
  const sys = system(project)
  const plain = dir('plain')
  const file = join(tmp, `file-${++n}`)
  writeFileSync(file, '')
  const notJson = join(tmp, `nj-${++n}.json`)
  writeFileSync(notJson, 'nope')
  const missing = join(tmp, `missing-${++n}.json`)
  const deep = join(tmp, 'no', 'dir', 'x.json')
  for (const [argv, io, want] of [
    [[], {}, 'say snap or diff (see --help)'],
    [['frob'], {}, 'unknown command frob (see --help)'],
    [['snap'], {}, 'snap needs a snap file (see --help)'],
    [['snap', 'x', 'y'], {}, 'unexpected y (see --help)'],
    [['snap', 'x', '--bogus'], {}, 'unknown option --bogus (see --help)'],
    [['snap', 'x', '--project'], {}, '--project needs a value'],
    [['snap', 'x.json', '--project', file], {}, `can't read the project ${file}: not a folder`],
    [['snap', 'x.json', '--project', join(tmp, 'no-such-dir')], {}, `can't read the project ${join(tmp, 'no-such-dir')}: ENOENT`],
    [['snap', 'x.json'], { cwd: plain }, `${plain} isn't in a git work tree: pass --project <dir>`],
    [['snap', deep, '--project', project], {}, `can't write the snap file ${deep}: ENOENT`],
    [['diff', missing, '--project', project], {}, `can't read the snap file ${missing}: ENOENT`],
  ]) {
    const r = cli(argv, { ...sys, ...io })
    assert.equal(r.code, EXIT.usage, `${JSON.stringify(argv)} → ${r.code}`)
    assert.deepEqual(r.err, [want], JSON.stringify(argv))
  }
  const r = cli(['diff', notJson, '--project', project], sys)
  assert.equal(r.code, EXIT.usage)
  assert.equal(r.err.length, 1)
  assert.ok(r.err[0].startsWith(`can't read the snap file ${notJson}: `) && !r.err[0].includes('\n'), r.err[0])
})

test('-h prints the help; a relative snap file is taken from the given cwd', () => {
  const h = cli(['-h'])
  assert.equal(h.code, EXIT.ok)
  assert.ok(h.out.join('\n').startsWith('JBIT footprint'), h.out.join('\n'))
  const project = repo()
  const sys = system(project)
  const where = dir('cwd')
  assert.equal(cli(['snap', 'rel.json', '--project', project], { ...sys, cwd: where }).code, EXIT.ok)
  assert.equal(JSON.parse(readFileSync(join(where, 'rel.json'), 'utf8')).project, project)
  assert.equal(cli(['diff', 'rel.json', '--project', project], { ...sys, cwd: where }).code, EXIT.ok)
})

test('an unexpected error exits 2 with its stack; importing the script with no argv[1] runs nothing', () => {
  const err = []
  assert.equal(main(['--help'], { out: () => { throw new Error('boom') }, err: s => err.push(s) }), EXIT.usage)
  assert.equal(err.length, 1)
  assert.match(err[0], /^Error: boom\n\s+at /)
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', `const m = await import(${JSON.stringify(SCRIPT)}); console.log(typeof m.main)`], { encoding: 'utf8' })
  assert.equal(r.status, 0, r.stderr)
  assert.equal(r.stdout, 'function\n')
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

test('decodeName keeps valid characters of every length beside bad bytes, and escapes each byte of a broken, overlong or surrogate sequence', () => {
  const name = hex => escapeName(decodeName(Buffer.from(hex.replace(/ /g, ''), 'hex')))
  const cases = {
    '62 ff': 'b\\xff',
    'c3 a9 ff': 'é\\xff',
    'ff c3 a9': '\\xffé',
    'e2 82 ac ff': '€\\xff',
    'ff e2 82 ac': '\\xff€',
    'f0 9f 98 80 ff': '😀\\xff',
    'ff f0 9f 98 80': '\\xff😀',
    'c3': '\\xc3', // truncated 2-byte
    'c3 41': '\\xc3A',
    'e2 82': '\\xe2\\x82', // truncated 3-byte
    'e2 82 41': '\\xe2\\x82A',
    'f0 9f 98': '\\xf0\\x9f\\x98', // truncated 4-byte
    'f0 9f 98 41': '\\xf0\\x9f\\x98A',
    'c0 af': '\\xc0\\xaf', // overlong
    'c1 bf': '\\xc1\\xbf',
    'e0 80 af': '\\xe0\\x80\\xaf',
    'f0 80 80 af': '\\xf0\\x80\\x80\\xaf',
    'ed a0 80': '\\xed\\xa0\\x80', // surrogate
    'f4 90 80 80': '\\xf4\\x90\\x80\\x80', // past U+10FFFF
    'f5 80 80 80': '\\xf5\\x80\\x80\\x80',
    '80 c3 a9': '\\x80é',
  }
  for (const [hex, want] of Object.entries(cases)) assert.equal(name(hex), want, hex)
  assert.equal(decodeName(Buffer.from('c3a9ff', 'hex')), 'é\udcff')
})

test('tempEntries lists a lone name that is not UTF-8, with no U+FFFD name beside it', { skip: process.platform !== 'linux' && 'needs a file system that takes any bytes' }, () => {
  const d = dir('lone')
  writeFileSync(Buffer.from(d + '/bad\xff', 'latin1'), '')
  assert.deepEqual(tempEntries(d, UID).map(escapeName), ['bad\\xff'])
})

test('gitTop is null, not empty, for a folder outside any git work tree', () => {
  assert.equal(gitTop(dir('plain')), null)
  const project = repo()
  assert.equal(gitTop(project), project)
})

test('repoPaths lists an untracked file a beside an untracked file ab', () => {
  const project = repo()
  for (const p of ['a', 'ab']) writeFileSync(join(project, p), '')
  assert.deepEqual(repoPaths(project), ['a', 'ab'])
})

/** Runs fn with a fake git on PATH whose body is the given sh. */
function withFakeGit(body, fn) {
  const bin = dir('git-bin')
  writeFileSync(join(bin, 'git'), `#!/bin/sh\n${body}\n`, { mode: 0o755 })
  const saved = process.env.PATH
  process.env.PATH = `${bin}:${saved}`
  try { return fn() } finally { process.env.PATH = saved }
}

test('a git listing over the 64 MiB buffer is reported as ENOBUFS, and a git killed by a signal names the signal', { skip: !unix && 'needs sh' }, () => {
  const project = dir('fake-repo')
  withFakeGit('head -c 67108865 /dev/zero', () =>
    assert.throws(() => repoPaths(project, project), { message: 'footprint: git failed: ENOBUFS' }))
  withFakeGit('kill -9 $$', () =>
    assert.throws(() => repoPaths(project, project), { message: 'footprint: git failed: killed by SIGKILL' }))
  withFakeGit('exit 3', () =>
    assert.throws(() => repoPaths(project, project), { message: 'footprint: git failed: exit 3' }))
})

test('on macOS, an lsof or ps that exits 2 with nothing on stderr reads as not supported, never as an empty list', { skip: !unix && 'needs sh' }, () => {
  const mac = fakeMac()
  const project = dir('project')
  writeFileSync(join(mac.bin, 'lsof'), '#!/bin/sh\nexit 2\n', { mode: 0o755 })
  assert.equal(mac.withEnv(() => listeningPorts({ platform: 'darwin', uid: UID })), null)
  assert.equal(mac.withEnv(() => projectProcesses({ platform: 'darwin', uid: UID, project, skip: new Set() })), null)
  writeFileSync(join(mac.bin, 'lsof'), `#!/bin/sh\nprintf 'p4002\\nn${project}\\n'\n`, { mode: 0o755 })
  writeFileSync(join(mac.bin, 'ps'), '#!/bin/sh\nexit 2\n', { mode: 0o755 })
  assert.equal(mac.withEnv(() => projectProcesses({ platform: 'darwin', uid: UID, project, skip: new Set() })), null)
})

test('a failed git is reported by its first non-blank stderr line, trimmed', { skip: !unix && 'needs sh' }, () => {
  const project = dir('fake-repo')
  withFakeGit(`printf '   \\n  fatal: broken  \\nmore\\n' >&2; exit 128`, () =>
    assert.throws(() => repoPaths(project, project), { message: 'footprint: git failed: fatal: broken' }))
})

test('a failed git\'s stderr line is escaped: control, C1 and bidi characters never reach the terminal raw', { skip: !unix && 'needs sh' }, () => {
  const project = dir('fake-repo')
  // git passes a crafted index extension name through to its error text; here the fake git prints ESC, NEL (C1) and RLO
  withFakeGit(`printf 'fatal: bad \\033[2J\\302\\205x\\342\\200\\256y\\n' >&2; exit 128`, () =>
    assert.throws(() => repoPaths(project, project), { message: 'footprint: git failed: fatal: bad \\x1b[2J\\x85x\\u{202e}y' }))
})

test('tempEntries skips an entry gone before its lstat even when the uid is unknown', () => {
  const t = dir('tmp')
  for (const name of ['gone', 'kept']) writeFileSync(join(t, name), '')
  const lstat = p => { if (p.endsWith('/gone')) throw Object.assign(new Error('ENOENT'), { code: 'ENOENT' }); return lstatSync(p) }
  assert.deepEqual(tempEntries(t, undefined, lstat), ['kept'])
})

test('on macOS, lsof finding no process in the project gives no processes, not "not supported"', { skip: !unix && 'needs sh' }, () => {
  const mac = fakeMac()
  const project = dir('project')
  const procs = () => mac.withEnv(() => projectProcesses({ platform: 'darwin', uid: UID, project, skip: new Set([4000]) }))
  mac.put('cwd', `p4000\nfcwd\nn${project}\np4003\nfcwd\nn/elsewhere\n`) // only footprint itself and one outside
  mac.put('rows', [row(4000, 'self'), row(4003, 'outside'), ''].join('\n'))
  assert.deepEqual(procs(), [])
  mac.drop('cwd') // lsof matches nothing at all
  assert.deepEqual(procs(), [])
})

test('diff for another project names the snap\'s project escaped, in one stderr line, and exits 2', () => {
  const project = repo()
  const snapFile = join(tmp, `snap-${++n}.json`)
  writeFileSync(snapFile, JSON.stringify({ version: 1, project: '/a\nb\x1bc', temp: [], repo: [], ports: null, processes: null }) + '\n')
  const r = cli(['diff', snapFile, '--project', project], system(project))
  assert.equal(r.code, EXIT.usage)
  assert.equal(EXIT.usage, 2)
  assert.deepEqual(r.out, [])
  assert.deepEqual(r.err, [`the snap was taken for /a\\nb\\x1bc, not ${escapeName(project)}`])
  assert.equal(r.err.join('\n').split('\n').length, 1)
})

test('diff with --project naming a folder whose name holds a newline and ESC prints that folder escaped, in one stderr line, and exits 2', { skip: process.platform === 'win32' && 'needs a file system that takes a newline in a name' }, () => {
  const other = repo()
  const id = ++n
  const evil = join(tmp, `a\nb\x1b[31m-${id}`)
  mkdirSync(evil)
  const snapFile = join(tmp, `snap-${++n}.json`)
  assert.equal(cli(['snap', snapFile, '--project', other], system(other)).code, EXIT.ok)
  const want = `the snap was taken for ${escapeName(other)}, not ${escapeName(tmp)}/a\\nb\\x1b[31m-${id}`

  const r = cli(['diff', snapFile, '--project', evil], system(evil))
  assert.equal(r.code, 2)
  assert.deepEqual(r.out, [])
  assert.deepEqual(r.err, [want])

  // the real process: nothing on stdout, exactly one line on stderr, no raw newline or ESC from the name
  const p = spawnSync(process.execPath, [SCRIPT, 'diff', snapFile, '--project', evil], { encoding: 'utf8' })
  assert.equal(p.status, 2)
  assert.equal(p.stdout, '')
  assert.equal(p.stderr, want + '\n')
  assert.doesNotMatch(p.stderr.slice(0, -1), /[\n\x1b]/)
})

// ---------- every outside name in a CLI message is escaped, one stderr line each

const EVIL = 'a\nb\x1b[31m'
const EVIL_SHOWN = 'a\\nb\\x1b[31m'
/** A fresh path in the test's temp folder whose last part holds EVIL, and that path as the CLI prints it. */
function evilPath(make) {
  const p = join(tmp, `${EVIL}-${++n}`)
  if (make === 'dir') mkdirSync(p)
  return { p, shown: `${escapeName(tmp)}/${EVIL_SHOWN}-${n}` }
}
function assertOneLine(r, want, code = EXIT.usage) {
  assert.equal(r.code, code)
  assert.equal(code, 2)
  assert.deepEqual(r.out, [])
  assert.deepEqual(r.err, [want])
  assert.doesNotMatch(r.err[0], /[\n\r\x1b]/)
}
const evilSkip = { skip: process.platform === 'win32' && 'needs a file system that takes a newline in a name' }

test('a missing snap file with a newline and ESC in its name is named escaped, in one stderr line', evilSkip, () => {
  const project = repo()
  const { p, shown } = evilPath()
  assertOneLine(cli(['diff', p, '--project', project], system(project)), `can't read the snap file ${shown}: ENOENT`)
})

test('a snap file that is not JSON gets its parse error escaped, in one stderr line', () => {
  const project = repo()
  const snapFile = join(tmp, `nj-${++n}.json`)
  writeFileSync(snapFile, `n${EVIL}ope`)
  let parse
  try { JSON.parse(`n${EVIL}ope`) } catch (e) { parse = e.message }
  assert.match(parse, /\x1b/) // the parse error repeats the file's bytes
  assertOneLine(cli(['diff', snapFile, '--project', project], system(project)), `can't read the snap file ${escapeName(snapFile)}: ${escapeName(parse)}`)
})

test('a JSON file that is not a snap, with a newline and ESC in its name, is named escaped, in one stderr line', evilSkip, () => {
  const project = repo()
  const { p, shown } = evilPath()
  writeFileSync(p, '{"version":1}')
  assertOneLine(cli(['diff', p, '--project', project], system(project)), `${shown} isn't a footprint snap file`)
})

test('an unknown option with a newline and ESC is named escaped, in one stderr line', () => {
  const project = repo()
  assertOneLine(cli(['snap', 'x.json', `--${EVIL}`], system(project)), `unknown option --${EVIL_SHOWN} (see --help)`)
})

test('an unknown command with a newline and ESC is named escaped, in one stderr line', () => {
  const project = repo()
  assertOneLine(cli([EVIL, 'x.json'], system(project)), `unknown command ${EVIL_SHOWN} (see --help)`)
})

test('unexpected extra arguments with a newline and ESC are named escaped, in one stderr line', () => {
  const project = repo()
  assertOneLine(cli(['snap', 'x.json', EVIL, 'z', '--project', project], system(project)), `unexpected ${EVIL_SHOWN} z (see --help)`)
})

test('a missing --project folder with a newline and ESC in its name is named escaped, in one stderr line', evilSkip, () => {
  const project = repo()
  const { p, shown } = evilPath()
  assertOneLine(cli(['snap', join(tmp, `s-${++n}.json`), '--project', p], system(project)), `can't read the project ${shown}: ENOENT`)
})

test('a working folder outside git with a newline and ESC in its name is named escaped, in one stderr line', evilSkip, () => {
  const project = repo()
  const { p, shown } = evilPath('dir')
  assertOneLine(cli(['snap', join(tmp, `s-${++n}.json`)], { ...system(project), cwd: p }), `${shown} isn't in a git work tree: pass --project <dir>`)
})

test('a snap file that cannot be written, with a newline and ESC in its folder name, is named escaped, in one stderr line', evilSkip, () => {
  const project = repo()
  const { p, shown } = evilPath()
  assertOneLine(cli(['snap', join(p, 's.json'), '--project', project], system(project)), `can't write the snap file ${shown}/s.json: ENOENT`)
})

test('a temp folder that cannot be read, with a newline and ESC in its name, is named escaped, in one stderr line', evilSkip, () => {
  const project = repo()
  const { p, shown } = evilPath()
  assertOneLine(cli(['snap', join(tmp, `s-${++n}.json`), '--project', project], { ...system(project), tmpdir: p }), `can't read the temp folder ${shown}: ENOENT`)
})
