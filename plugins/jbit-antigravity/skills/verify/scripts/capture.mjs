#!/usr/bin/env node
// JBIT capture: screenshots of a page at given widths and themes, with its console log, and a pixel compare of two
// folders of screenshots. Node built-ins only. Playwright is found at run time (the project's own, else a JBIT cache)
// and loaded by dynamic import of a resolved absolute path, never by bare package name, so host builds can copy this file.
// Run `node capture.mjs --help` for usage.
import Module, { createRequire } from 'node:module'
import { spawn } from 'node:child_process'
import { constants, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, lstatSync, realpathSync, rmdirSync, rmSync, unlinkSync, writeFileSync, statSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const SELF = fileURLToPath(import.meta.url)
const PIN = '1.65.0'
const PACKAGE = 'playwright-core'
const DOWNLOAD = 'about 130 MB download, about 290 MB on disk'

/** Exit codes, also listed in --help. */
export const EXIT = { ok: 0, failed: 1, usage: 2, noPlaywright: 3, launch: 4, install: 5 }

const HELP = `JBIT capture — screenshots and pixel compare with Playwright (Chromium headless shell).

Usage:
  node capture.mjs shot <url|file> --name <name> --out <dir> [options]
  node capture.mjs record <url|file> --name <name> --out <dir> --steps <file.json> [options]
  node capture.mjs compare <before-dir> <after-dir> [--threshold <fraction>]
  node capture.mjs where              which Playwright would be used
  node capture.mjs install            install playwright-core@${PIN} + Chromium headless shell into the JBIT cache
  node capture.mjs --help
  (--install, --where and --compare <before> <after> work as the commands above)

shot writes <out>/<name>-<width>-<theme>.png for every width x theme, and <out>/<name>-console.txt holding console
messages, page errors and failed requests. URLs must be http, https or file (a local path is taken as a file).
  --name <name>          file name stem: letters, digits, '.', '_' or '-'
  --out <dir>            output folder (created)
  --widths <list>        viewport widths in CSS px, default 390,1280
  --height <px>          viewport height, default 800
  --themes <list>        light, dark or both (prefers-color-scheme emulation), default light,dark
  --wait-for <selector>  wait for this selector to be visible before the shot
  --steps <file.json>    actions to reach the state, run after load: a JSON array of
                         {"click": sel} {"fill": sel, "value": text} {"press": key, "selector"?: sel}
                         {"waitFor": sel} {"goto": url}
                         Any action may add "dialog": "accept" or "dismiss" (and with accept, "promptText": text)
                         to settle the alert, confirm, prompt or beforeunload dialogs opened while it runs.
  --mask <selector>      cover matching elements in the shot (repeatable), for hiding data
  --viewport-only        shoot the viewport only, not the full page
  --timeout <ms>         load, wait and step timeout, default 30000
  --compare <dir>        after the shots, compare this run's shots in <out> with the same names in <dir>
  --threshold <fraction> for --compare and compare: largest fraction of differing pixels that still passes, default 0.001

Dialogs: every dialog is settled and logged to <name>-console.txt and the output as
  [dialog] <type> "<message, one line, cut at 200 characters>" -> <accepted|dismissed> (<step|default>) at <load|step N|after steps>
Without a step's "dialog" the default is Playwright's: dismissed (a confirm answers Cancel, a prompt null), but a
beforeunload is accepted. A step's "dialog" lasts only while that step runs, then the default comes back; a
dialog opened later (by a timer, say) gets the default.

record films the page while its steps run, for checks that depend on motion (a transition, an animation, a drag).
It writes <out>/<name>-<width>-<theme>.webm for every width x theme, stills from the recording at
<out>/frames/<name>-<width>-<theme>-<ms>ms.png (animations keep running), and <out>/<name>-console.txt as shot does.
It takes shot's --widths, --height, --themes, --wait-for, --steps (required), --mask and --timeout, and:
  --frames <ms,...>      still times in ms from the start of the first step (approximate), at most 50; given, the
                         recording runs until the last one, and one that can't be taken fails the run.
                         Default 0,250,500,1000,2000, keeping those inside the recording
  --hold <ms>            keep recording this long after the last step, default 1000
  --mask covers stills only; the video is not masked: don't record a screen showing real personal data.
At most 8 recordings (widths x themes). A recording never runs past 30 s from the page's opening, and no still is
taken after it stops. An earlier run's video and stills under the same name, width and theme are removed first.
Refused before any browser starts: a --name holding "..", "/" or "\\"; an --out outside the git top level of the
current folder (outside git, the current folder itself), where neither may be / or the home folder and a non-git
folder may not be writable by others (/tmp), and outside the temp folder's private folders (the first folder below
the temp folder must be yours, a real folder and closed to everyone else, mode 700, as the scratchpad is); and any
output file or the frames folder that exists as a link. The console log keeps at most 1000 lines of 2000 characters.
Video needs Playwright's ffmpeg: without it record names the command that installs it and writes nothing.

compare reports, for each PNG in both folders, changed or unchanged and the fraction of pixels that differ (a size
change counts as fully changed). A before file missing from after fails; files only in after are listed.

Options for every command:
  --project <dir>        project whose Playwright is looked up first, default the current directory

Playwright lookup, in order: the project's playwright-core or playwright (resolved from --project), then the JBIT
cache: $JBIT_CAPTURE_CACHE, else \${XDG_CACHE_HOME:-~/.cache}/jbit/capture (macOS ~/Library/Caches/jbit/capture,
Windows %LOCALAPPDATA%\\jbit\\capture). With neither, nothing is downloaded: install needs the user's yes.

Exit codes: 0 ok; 1 page failed to load, logged a console error or page error, a compare change over the threshold, or a before shot missing from after;
2 usage error or refused URL; 3 no Playwright found; 4 the browser would not launch; 5 install failed.`

class Exit extends Error {
  constructor(code, message) { super(message); this.code = code }
}

// ---------- arguments

const VALUE_FLAGS = new Set(['--frames', '--hold', '--name', '--out', '--widths', '--height', '--themes', '--wait-for', '--steps', '--mask', '--timeout', '--compare', '--threshold', '--project'])
const BOOL_FLAGS = new Set(['--viewport-only', '--help', '-h'])

function parseArgs(argv) {
  const opts = { _: [], mask: [] }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (VALUE_FLAGS.has(a)) {
      if (i + 1 >= argv.length) throw new Exit(EXIT.usage, `${a} needs a value`)
      const v = argv[++i]
      if (a === '--mask') opts.mask.push(v)
      else opts[a.slice(2)] = v
    } else if (BOOL_FLAGS.has(a)) opts[a.replace(/^-+/, '')] = true
    else if (a.startsWith('-') && !['--install', '--where'].includes(a)) throw new Exit(EXIT.usage, `unknown option ${a} (see --help)`)
    else opts._.push(a)
  }
  return opts
}

function list(value, fallback) {
  return (value ?? fallback).split(',').map(s => s.trim()).filter(Boolean)
}

function number(value, fallback, name, min, max) {
  const n = value === undefined ? fallback : Number(value)
  if (!Number.isFinite(n) || n < min || n > max) throw new Exit(EXIT.usage, `${name} must be a number from ${min} to ${max}, got ${value}`)
  return n
}

/** A URL to open, or a refusal: only http, https and file. A Windows drive path or an existing local path is a file. */
export function checkUrl(input, base) {
  if (!base) {
    if (/^[a-zA-Z]:[\\/]/.test(input)) return new URL(`file:///${input.replace(/\\/g, '/')}`).href
    if (existsSync(input)) return pathToFileURL(resolve(input)).href
  }
  let url
  try { url = base ? new URL(input, base) : new URL(input) } catch {
    throw new Exit(EXIT.usage, `not a URL or an existing file: ${input}`)
  }
  if (!['http:', 'https:', 'file:'].includes(url.protocol)) throw new Exit(EXIT.usage, `refused URL scheme ${url.protocol} in ${input}: only http, https and file`)
  return url.href
}

/** Text with every URL's user:password dropped and its query values masked, for logs. A URL ends at a '"' (never raw in one). */
export function redact(text) {
  return String(text).replace(/\b([a-z][a-z0-9+.-]*:\/\/)(?:[^\s/?#@"]*@)?([^\s?#)"]*)(\?[^\s#)"]*)?/gi, (_, scheme, rest, query) =>
    scheme + rest + (query ? '?' + query.slice(1).split('&').map(kv => kv.includes('=') ? `${kv.split('=')[0]}=[masked]` : kv && '[masked]').join('&') : ''))
}

// ---------- Playwright lookup

export function cacheDir(env = process.env, platform = process.platform) {
  if (env.JBIT_CAPTURE_CACHE) return resolve(env.JBIT_CAPTURE_CACHE)
  if (platform === 'darwin') return join(homedir(), 'Library', 'Caches', 'jbit', 'capture')
  if (platform === 'win32') return join(env.LOCALAPPDATA || join(homedir(), 'AppData', 'Local'), 'jbit', 'capture')
  return join(env.XDG_CACHE_HOME || join(homedir(), '.cache'), 'jbit', 'capture')
}

/** The folder holding the package.json of the package whose entry file this is. */
function packageRoot(file, name) {
  let dir = dirname(file)
  while (dir !== dirname(dir)) {
    const pj = join(dir, 'package.json')
    if (existsSync(pj)) {
      try { if (JSON.parse(readFileSync(pj, 'utf8')).name === name) return dir } catch { /* keep looking */ }
    }
    dir = dirname(dir)
  }
  return dirname(file)
}

/** Like packageRoot, but null unless a package.json named `name` holds the file. */
function namedRoot(file, name) {
  const root = packageRoot(file, name)
  try { return JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).name === name ? root : null } catch { return null }
}

/**
 * Hold everything Playwright loads inside `allowed` (real folder paths ending in a separator): its own optional requires
 * (ws's bufferutil and utf-8-validate, proxy and CLI extras) would otherwise resolve up every parent node_modules,
 * NODE_PATH and the global prefix. ws's two are switched off; anything else that resolves outside is refused, as a
 * module that can't be found, which optional requires already handle. Node builtins pass.
 */
let confinedTo = null
function confine(allowed) {
  process.env.WS_NO_BUFFER_UTIL = '1'
  process.env.WS_NO_UTF_8_VALIDATE = '1'
  const first = !confinedTo
  confinedTo = allowed
  if (!first) return
  const check = file => {
    let real
    try { real = realpathSync(file) } catch { real = file }
    if (confinedTo.some(a => real.startsWith(a))) return
    const err = new Error(`capture.mjs refused to load ${real}: Playwright may only load files inside ${confinedTo.map(a => a.slice(0, -1)).join(' or ')}`)
    err.code = 'MODULE_NOT_FOUND'
    throw err
  }
  if (typeof Module.registerHooks === 'function') {
    Module.registerHooks({ resolve(specifier, context, next) {
      const r = next(specifier, context)
      if (r.url?.startsWith('file:')) check(fileURLToPath(r.url))
      return r
    } })
  } else {
    const original = Module._resolveFilename
    Module._resolveFilename = function (...args) {
      const file = original.apply(this, args)
      if (isAbsolute(file)) check(file)
      return file
    }
  }
}

/** Import the Playwright findPlaywright chose, confined to the folders it came from. */
async function importPlaywright(found) {
  confine(found.allowed)
  const mod = await import(pathToFileURL(found.entry).href)
  return mod.chromium ? mod : mod.default
}

function version(root) {
  try { return JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version } catch { return 'unknown' }
}

/**
 * Whether a lookup marker (`.git`, pnpm-workspace.yaml, package.json) counts: on POSIX only when the current user owns
 * it, so a file someone else planted in a shared folder can't widen the lookup. Tests pass their own `owned`.
 */
export function ownedByMe(path, stat) {
  return typeof process.getuid !== 'function' || stat.uid === process.getuid()
}

function marker(path, owned) {
  let stat
  try { stat = lstatSync(path) } catch { return null }
  return owned(path, stat) ? stat : null
}

/** The nearest folder at or above `start` holding a `.git` file (worktrees, submodules) or folder we own, else null. */
function gitTop(start, owned) {
  for (let dir = start; ; dir = dirname(dir)) {
    if (marker(join(dir, '.git'), owned)) return dir
    if (dir === dirname(dir)) return null
  }
}

const nonEmpty = a => Array.isArray(a) && a.length > 0

/** A workspace root holds a pnpm-workspace.yaml file, or a package.json whose `workspaces` is a non-empty array or { packages: [...] }. */
function isWorkspaceRoot(dir, owned) {
  if (marker(join(dir, 'pnpm-workspace.yaml'), owned)?.isFile()) return true
  const pj = join(dir, 'package.json')
  if (!marker(pj, owned)?.isFile()) return false
  try {
    const ws = JSON.parse(readFileSync(pj, 'utf8')).workspaces
    return nonEmpty(ws) || (!!ws && typeof ws === 'object' && nonEmpty(ws.packages))
  } catch { return false }
}

function realOrResolved(dir) {
  try { return realpathSync(dir) } catch { return resolve(dir) }
}

/** The nearest workspace root from the project's real path up to and including its git top level; null with no `.git` above. */
export function workspaceRoot(projectDir, { owned = ownedByMe } = {}) {
  const start = realOrResolved(projectDir)
  const top = gitTop(start, owned)
  if (!top) return null
  for (let dir = start; ; dir = dirname(dir)) {
    if (isWorkspaceRoot(dir, owned)) return dir
    if (dir === top || dir === dirname(dir)) return null
  }
}

const NAMES = ['playwright-core', 'playwright', '@playwright/test']

/** Which Playwright would be used: { source: 'project'|'cache', entry, root, name, version, browsers? } or a miss. */
export function findPlaywright(projectDir, cache = cacheDir(), { owned = ownedByMe } = {}) {
  // Project code runs only from the project's own node_modules or its workspace root's (bounded by the git top level;
  // see workspaceRoot), both taken from real paths. A node_modules that is itself a link doesn't count. The package must
  // sit at <folder>/node_modules/<name>, its real path must stay inside one of those two node_modules (pnpm links into
  // <root>/node_modules/.pnpm pass; a store elsewhere doesn't), and resolving from <folder> must land inside that
  // package — never a parent folder's node_modules, NODE_PATH or a global folder. The entry is reported by real path.
  // A miss also says what was skipped and why; finding that out resolves or loads nothing more.
  const notMine = new Set()
  const track = (p, stat) => { const ok = owned(p, stat); if (!ok) notMine.add(p); return ok }
  const base = realOrResolved(projectDir)
  const ws = workspaceRoot(base, { owned: track })
  const candidates = ws && ws !== base ? [base, ws] : [base]
  const rejected = []
  const folders = candidates.filter(f => {
    const nm = join(f, 'node_modules')
    let real
    try { real = realpathSync(nm) } catch { return false }
    if (real === nm) return true
    for (const name of NAMES) {
      const path = join(nm, name)
      if (existsSync(path)) rejected.push({ path, target: realOrResolved(path), reason: `its node_modules is a link (to ${real})` })
    }
    return false
  })
  const inside = p => folders.some(f => p.startsWith(join(f, 'node_modules') + sep))
  for (const from of folders) {
    const req = createRequire(join(from, '__jbit_capture__.js'))
    for (const name of NAMES) {
      const path = join(from, 'node_modules', name)
      let pkg, entry
      try { pkg = realpathSync(path) + sep } catch { continue }
      if (!inside(pkg)) {
        rejected.push({ path, target: pkg.slice(0, -1), reason: "the target is outside the project's and workspace root's node_modules (a global store?)" })
        continue
      }
      try { entry = realpathSync(req.resolve(name)) } catch {
        rejected.push({ path, target: pkg.slice(0, -1), reason: "its entry file can't be resolved" })
        continue
      }
      if (!entry.startsWith(pkg)) {
        rejected.push({ path, target: entry, reason: 'its entry file resolves outside the package' })
        continue
      }
      // playwright and @playwright/test only wrap playwright-core, and their own requires would resolve unbounded (up every
      // parent node_modules, NODE_PATH, the global prefix). So follow their chain to playwright-core hop by hop, each hop
      // held inside the allowed folders, and import that: playwright-core has no dependencies and loads only its own files.
      let at = entry
      let core = name === 'playwright-core' ? entry : null
      for (const dep of name === '@playwright/test' ? ['playwright', 'playwright-core'] : name === 'playwright' ? ['playwright-core'] : []) {
        let next
        try { next = realpathSync(createRequire(at).resolve(dep)) } catch { next = null }
        const depRoot = next && namedRoot(next, dep)
        const why = !next ? `${dep} can't be resolved from it`
          : !inside(next) ? `${dep} resolves outside the project's and workspace root's node_modules`
          : !depRoot || !inside(depRoot + sep) ? `${dep} resolves to a file that isn't inside a ${dep} package`
          : null
        if (why) {
          rejected.push({ path, target: next ?? pkg.slice(0, -1), reason: `playwright-core wasn't found beside it: ${why}` })
          break
        }
        at = next
        if (dep === 'playwright-core') core = next
      }
      if (!core) continue
      const root = packageRoot(core, 'playwright-core')
      return { source: 'project', name: 'playwright-core', via: name === 'playwright-core' ? undefined : name, entry: core, root, version: version(root), allowed: folders.map(f => join(f, 'node_modules') + sep) }
    }
  }
  const lib = join(cache, 'lib')
  const root = join(lib, 'node_modules', PACKAGE)
  const browsers = join(cache, 'browsers')
  const hasLib = existsSync(join(root, 'package.json'))
  const hasShell = existsSync(browsers) && readdirSync(browsers).some(n => n.startsWith('chromium_headless_shell-'))
  if (hasLib && hasShell) {
    let nm, entry
    try {
      nm = realpathSync(join(lib, 'node_modules')) + sep
      entry = realpathSync(createRequire(join(lib, '__jbit_capture__.js')).resolve(PACKAGE))
    } catch { entry = null }
    if (entry?.startsWith(nm)) return { source: 'cache', name: PACKAGE, entry, root: packageRoot(entry, PACKAGE), version: version(root), browsers, allowed: [nm] }
  }
  return {
    source: null, projectDir: resolve(projectDir), workspace: ws && ws !== base ? ws : null, cache, hasLib, hasShell,
    rejected, notMine: [...notMine],
    pnp: candidates.flatMap(f => ['.pnp.cjs', '.pnp.loader.mjs'].map(n => join(f, n))).filter(p => existsSync(p)),
    members: ws && ws === base ? membersWithPlaywright(ws) : [],
  }
}

const MAX_MEMBERS = 10

/** Member patterns from pnpm-workspace.yaml's `packages:` list (a plain line parse, no YAML library), else package.json `workspaces`. */
function memberPatterns(root) {
  try {
    const lines = readFileSync(join(root, 'pnpm-workspace.yaml'), 'utf8').split(/\r?\n/)
    const start = lines.findIndex(l => /^packages\s*:\s*(#.*)?$/.test(l))
    if (start >= 0) {
      const out = []
      for (const l of lines.slice(start + 1)) {
        if (/^\s*(#.*)?$/.test(l)) continue
        const m = /^\s*-\s*(['"]?)([^'"#]*?)\1\s*(#.*)?$/.exec(l)
        if (!m) break
        out.push(m[2])
      }
      return out
    }
  } catch { /* no pnpm-workspace.yaml: try package.json */ }
  try {
    const ws = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).workspaces
    const list = Array.isArray(ws) ? ws : ws?.packages
    return Array.isArray(list) ? list.filter(p => typeof p === 'string') : []
  } catch { return [] }
}

/**
 * Members (relative paths) matched by a plain `<dir>` or `<dir>/*` pattern whose own node_modules holds a Playwright
 * package folder, at most MAX_MEMBERS. Existence only: nothing is resolved or loaded. Patterns with `**`, `!` or other
 * glob characters, absolute paths and `..` are skipped.
 */
function membersWithPlaywright(root) {
  const found = []
  const add = rel => {
    if (found.length < MAX_MEMBERS && !found.includes(rel) && NAMES.some(n => existsSync(join(root, rel, 'node_modules', n)))) found.push(rel)
  }
  for (const raw of memberPatterns(root)) {
    const p = raw.trim().replace(/^\.\//, '').replace(/\/+$/, '')
    const star = p.endsWith('/*')
    const dir = star ? p.slice(0, -2) : p
    if (!dir || /[*?[\]{}!]/.test(dir) || dir.startsWith('/') || dir.split('/').includes('..')) continue
    if (!star) { add(dir); continue }
    let entries
    try { entries = readdirSync(join(root, dir), { withFileTypes: true }) } catch { continue }
    for (const name of entries.filter(e => e.isDirectory() && e.name !== 'node_modules').map(e => e.name).sort()) add(`${dir}/${name}`)
  }
  return found
}

function missingMessage(found) {
  const partial = found.hasLib || found.hasShell ? ` (incomplete: ${found.hasLib ? '' : `no ${PACKAGE}`}${!found.hasLib && !found.hasShell ? ', ' : ''}${found.hasShell ? '' : 'no Chromium headless shell'})` : ''
  const where = join(found.projectDir, 'node_modules') + (found.workspace ? ` or the workspace root's ${join(found.workspace, 'node_modules')}` : '')
  const lines = [
    'No Playwright found: nothing was captured or compared.',
    `  project: no ${found.rejected?.length ? 'usable ' : ''}playwright-core, playwright or @playwright/test in ${where}${found.rejected?.length ? ' (skipped below)' : ''}`,
  ]
  for (const r of found.rejected ?? []) lines.push(`  skipped: ${r.path} -> ${r.target}: ${r.reason}`)
  for (const p of found.notMine ?? []) lines.push(`  skipped: ${p}, as another user owns it`)
  if (found.pnp?.length) lines.push(`  Yarn Plug'n'Play (${found.pnp.join(', ')}) isn't supported: set \`nodeLinker: node-modules\` in .yarnrc.yml and reinstall, or use the JBIT cache.`)
  if (found.members?.length) {
    lines.push(`  members with their own Playwright: ${found.members.join(', ')} (a member's Playwright is never chosen from the workspace root)`)
    const hint = relative(process.cwd(), join(found.projectDir, found.members[0])) || '.'
    lines.push(`  to use one, run with --project ${/^[\w./-]+$/.test(hint) ? hint : sq(hint)}`)
  }
  lines.push(
    `  cache:   none at ${found.cache}${partial}`,
    `To take screenshots, \`install\` would download ${PACKAGE}@${PIN} and the Chromium headless shell`,
    `(${DOWNLOAD}) into ${found.cache} — nothing goes into the project.`,
    "That download needs the user's yes. Once they agree, run:",
    `  node ${sq(SELF)} install`,
    'Nothing was downloaded.',
  )
  return lines.join('\n')
}

function describe(found) {
  if (!found.source) return missingMessage(found)
  const lines = [`playwright: ${found.source} — ${found.name}@${found.version}${found.via ? ` (via ${found.via})` : ''}`, `  module:   ${found.entry}`]
  if (found.browsers) lines.push(`  browsers: ${found.browsers}`)
  else lines.push(`  browsers: the project's own (PLAYWRIGHT_BROWSERS_PATH, else Playwright's default cache)`)
  return lines.join('\n')
}

async function loadPlaywright(projectDir) {
  const found = findPlaywright(projectDir)
  if (!found.source) throw new Exit(EXIT.noPlaywright, missingMessage(found))
  if (found.browsers) process.env.PLAYWRIGHT_BROWSERS_PATH = found.browsers
  const pw = await importPlaywright(found)
  if (!pw?.chromium) throw new Exit(EXIT.launch, `${found.entry} has no chromium export`)
  return { pw, found }
}

/** Single-quoted for a POSIX shell, so nothing in a folder name expands. */
const sq = text => `'${String(text).replace(/'/g, `'\\''`)}'`

/** The root command for missing system libraries, for the user to run: never the project's own node_modules code. */
function installDepsCommand() {
  const cli = join(cacheDir(), 'lib', 'node_modules', PACKAGE, 'cli.js')
  if (existsSync(cli)) return `sudo ${sq(process.execPath)} ${sq(cli)} install-deps chromium`
  return `sudo npx playwright@${PIN} install-deps chromium\n  (or first, with the user's yes, node ${sq(SELF)} install — then use the cache's own copy)`
}

async function launch(projectDir) {
  const { pw, found } = await loadPlaywright(projectDir)
  try {
    return { browser: await pw.chromium.launch({ headless: true }), found }
  } catch (err) {
    const msg = String(err?.message ?? err)
    if (/missing dependencies|shared libraries|install-deps/i.test(msg)) {
      throw new Exit(EXIT.launch, [
        `The browser would not launch: this system is missing libraries Chromium needs (${found.source} Playwright).`,
        'Installing them needs root, so this script does not do it. Ask the user to run:',
        `  ${installDepsCommand()}`,
        '',
        msg.split('\n').slice(0, 12).join('\n'),
      ].join('\n'))
    }
    if (/Executable doesn't exist|browserType\.launch.*not found|please run.*install/i.test(msg)) {
      const fix = found.source === 'cache'
        ? `the cache at ${dirname(found.browsers)} has no working browser; with the user's yes run: node ${sq(SELF)} install`
        : `the project's Playwright has no browser installed; the project's own setup installs it (e.g. \`npx playwright install chromium\` in the project), with the user's yes`
      throw new Exit(EXIT.launch, `The browser would not launch: ${fix}\n\n${msg.split('\n').slice(0, 8).join('\n')}`)
    }
    throw new Exit(EXIT.launch, `The browser would not launch (${found.source} Playwright, ${found.entry}):\n${msg}`)
  }
}

// ---------- shot

const STEP_KINDS = ['click', 'fill', 'press', 'waitFor', 'goto']

const DIALOG_ACTIONS = ['accept', 'dismiss']
const PROMPT_MAX = 1000
const MESSAGE_MAX = 200

/** A dialog's message as one bounded line: control characters dropped, whitespace runs folded. */
export function dialogMessage(text, max = MESSAGE_MAX) {
  const flat = String(text ?? '').replace(/[\p{Cc}\p{Cf}\u2028\u2029]+/gu, ' ').replace(/\s+/g, ' ').trim()
  return flat.length > max ? `${flat.slice(0, max)}…` : flat
}

/**
 * The action for one dialog: the running step's "dialog" if it has one, else Playwright's default (dismiss, but
 * accept beforeunload). Never throws: whatever goes wrong, a dialog still gets an action.
 */
export function dialogAction(type, step) {
  try {
    if (step && DIALOG_ACTIONS.includes(step.dialog)) {
      if (step.dialog === 'dismiss') return { action: 'dismiss', by: 'step' }
      return { action: 'accept', promptText: typeof step.promptText === 'string' ? step.promptText : undefined, by: 'step' }
    }
    return { action: type === 'beforeunload' ? 'accept' : 'dismiss', by: 'default' }
  } catch {
    return { action: 'dismiss', by: 'default' }
  }
}

const watched = new WeakSet()

/**
 * Settle and log the dialogs of the context's first page and of every page it opens later (popups included).
 * Each page gets one handler, however often it is seen.
 */
export function watchDialogs(context, page, current, log) {
  const attach = p => {
    try {
      if (!p || watched.has(p)) return
      watched.add(p)
      onDialogs(p, current, log)
    } catch {}
  }
  context.on('page', attach)
  attach(page)
}

/**
 * Settle every dialog the page opens, then log it. The line is finished here (the message redacted, then quoted),
 * so the logger must not redact it again. An unsettled dialog hangs the page, so the settle runs first
 * and on its own: a failure in reading or logging the dialog can't stop it, and a settle that fails (the dialog
 * already closed) falls back to dismiss and is swallowed.
 */
export function onDialogs(page, current, log) {
  page.on('dialog', dialog => {
    let type = 'dialog'
    try { type = dialog.type() } catch {}
    const at = (() => { try { return current() } catch { return { label: '?' } } })()
    const { action, promptText, by } = dialogAction(type, at.step)
    let settled
    try {
      settled = Promise.resolve(action === 'accept' ? dialog.accept(promptText) : dialog.dismiss())
    } catch (err) {
      settled = Promise.reject(err)
    }
    settled.catch(() => { try { return dialog.dismiss() } catch {} }).catch(() => {})
    try {
      let message = ''
      try { message = dialogMessage(redact(dialog.message())) } catch {}
      const done = action === 'accept' ? `accepted${promptText !== undefined ? ' with the step\'s promptText' : ''}` : 'dismissed'
      log(`[dialog] ${type} ${JSON.stringify(message)} -> ${done} (${by}) at ${at.label}`)
    } catch {}
  })
}

// the keys each action may carry; "dialog" and "promptText" ride on any of them
const STEP_KEYS = { click: [], fill: ['value'], press: ['selector'], waitFor: [], goto: [] }
const DIALOG_KEYS = ['dialog', 'promptText']

/** A key as it may appear in an error: one line, bounded. */
const keyName = k => JSON.stringify(dialogMessage(k, 40))

/** A step for an error message: its keys only, never a value the user typed (a fill's value, a promptText). */
export function stepShape(s) {
  if (s === null || typeof s !== 'object') return s === null ? 'null' : typeof s
  if (Array.isArray(s)) return 'an array'
  const keys = Object.keys(s)
  return `{${keys.slice(0, 10).map(keyName).join(', ')}${keys.length > 10 ? ', …' : ''}}`
}

export function readSteps(file) {
  let steps
  try { steps = JSON.parse(readFileSync(file, 'utf8')) } catch (err) {
    // a JSON syntax error quotes the file's text, which may hold a typed value: give the position only
    const why = err instanceof SyntaxError ? `not valid JSON${/position \d+/.exec(err.message)?.[0] ? ` (at ${/position \d+/.exec(err.message)[0]})` : ''}` : err.message
    throw new Exit(EXIT.usage, `can't read steps file ${file}: ${why}`)
  }
  if (!Array.isArray(steps)) throw new Exit(EXIT.usage, `steps file ${file} must hold a JSON array`)
  if (steps.length > 50) throw new Exit(EXIT.usage, `steps file ${file} has ${steps.length} steps; keep it to 50`)
  steps.forEach((s, i) => {
    const kinds = s && typeof s === 'object' && !Array.isArray(s) ? STEP_KINDS.filter(k => k in s) : []
    if (!kinds.length && s && typeof s === 'object' && ('dialog' in s || 'promptText' in s)) {
      throw new Exit(EXIT.usage, `step ${i + 1}: "dialog" goes on an action (${STEP_KINDS.join(', ')}), not alone: ${stepShape(s)}`)
    }
    if (kinds.length !== 1) throw new Exit(EXIT.usage, `step ${i + 1} must have exactly one of ${STEP_KINDS.join(', ')}: ${stepShape(s)}`)
    const k = kinds[0]
    const allowed = [k, ...STEP_KEYS[k], ...DIALOG_KEYS]
    const unknown = Object.keys(s).find(key => !allowed.includes(key))
    if (unknown !== undefined) throw new Exit(EXIT.usage, `step ${i + 1}: unknown key ${keyName(unknown)} on a ${k} step (it takes ${allowed.map(a => `"${a}"`).join(', ')})`)
    if (typeof s[k] !== 'string' || !s[k]) throw new Exit(EXIT.usage, `step ${i + 1}: ${k} needs a string`)
    if (k === 'fill' && typeof s.value !== 'string') throw new Exit(EXIT.usage, `step ${i + 1}: fill needs a string "value"`)
    if ('dialog' in s && !DIALOG_ACTIONS.includes(s.dialog)) throw new Exit(EXIT.usage, `step ${i + 1}: "dialog" must be "accept" or "dismiss"`)
    if ('promptText' in s) {
      if (typeof s.promptText !== 'string') throw new Exit(EXIT.usage, `step ${i + 1}: "promptText" must be a string`)
      if (s.promptText.length > PROMPT_MAX) throw new Exit(EXIT.usage, `step ${i + 1}: "promptText" has ${s.promptText.length} characters; keep it to ${PROMPT_MAX}`)
      if (s.dialog !== 'accept') throw new Exit(EXIT.usage, `step ${i + 1}: "promptText" needs "dialog": "accept"`)
    }
  })
  return steps
}

async function runStep(page, step, baseUrl, timeout) {
  if ('click' in step) return page.click(step.click, { timeout })
  if ('fill' in step) return page.fill(step.fill, step.value, { timeout })
  if ('press' in step) return step.selector ? page.press(step.selector, step.press, { timeout }) : page.keyboard.press(step.press)
  if ('waitFor' in step) return page.waitForSelector(step.waitFor, { state: 'visible', timeout })
  if ('goto' in step) {
    const r = await page.goto(checkUrl(step.goto, page.url() || baseUrl), { waitUntil: 'load', timeout })
    if (r && r.status() >= 400) throw new Error(`goto ${step.goto} answered HTTP ${r.status()}`)
  }
}

const LOG_LINE_MAX = 2000
const LOG_LINES_MAX = 1000
const PROBLEMS_SHOWN = 20
const DIALOGS_ECHOED = 50

/** Text from the page, cut when it is captured, so a hostile page can't make us hold or redact megabytes. */
export function clip(text, max = LOG_LINE_MAX) {
  text = String(text)
  return text.length > max ? `${text.slice(0, max)}… [cut at ${max} characters]` : text
}

/** The run's problems: every one counts (any fails the run), the first PROBLEMS_SHOWN are kept to print, each clipped. */
export function problemList(shown = PROBLEMS_SHOWN) {
  const kept = []
  let count = 0
  return {
    push(text) { if (count++ < shown) kept.push(clip(text)) },
    get length() { return count },
    lines() { return [...kept, ...(count > kept.length ? [`and ${count - kept.length} more`] : [])] },
  }
}

/** Print the FAILED summary: at most PROBLEMS_SHOWN problems, then "and N more". */
function reportProblems(problems, logFile) {
  console.error(`FAILED: ${problems.length} problem(s) — see ${logFile}`)
  for (const p of problems.lines()) console.error(`  ${p}`)
}

/**
 * The run's console log, bounded: each line cut at LOG_LINE_MAX characters, and at most LOG_LINES_MAX lines kept, then
 * one "[truncated: N more lines]" line. Dialog lines and the "==" headers have their own allowance of as many again,
 * so a console flood can't push them out. Problems are kept apart from the log, so an error past the cap still fails the run.
 */
export function boundedLog({ lineMax = LOG_LINE_MAX, linesMax = LOG_LINES_MAX, echoMax = DIALOGS_ECHOED, print = console.log } = {}) {
  const lines = []
  let kept = 0
  let keptKey = 0
  let dropped = 0
  let echoed = 0
  return {
    /** Print a dialog line to stdout: the first echoMax only, the rest counted for echoSummary. */
    echo(line) { if (echoed++ < echoMax) print(clip(line, lineMax)) },
    echoSummary() { if (echoed > echoMax) print(`[dialog] ${echoed - echoMax} more (all in the console log, up to its cap)`) },
    push(line) {
      line = String(line)
      if (line.length > lineMax) line = `${line.slice(0, lineMax)}… [cut at ${lineMax} characters]`
      const key = line.startsWith('[dialog]') || line.startsWith('== ')
      if (key ? keptKey++ < linesMax : kept++ < linesMax) lines.push(line)
      else dropped++
    },
    join(separator) {
      return [...lines, ...(dropped ? [`[truncated: ${dropped} more lines]`] : [])].join(separator)
    },
  }
}

/** Log the page's console, page errors, dialogs, failed requests and HTTP errors; console and page errors are problems. */
export function watchPage(context, page, label, current, { log, note, problem }) {
  page.on('console', m => {
    const loc = m.location?.()
    const text = clip(m.text())
    note(`[console.${m.type()}] ${text}${loc?.url ? ` (${clip(loc.url)}:${loc.lineNumber})` : ''}`)
    if (m.type() === 'error') problem(`${label}: console error: ${text}`)
  })
  page.on('pageerror', e => {
    const text = clip(e?.message ?? e)
    note(`[pageerror] ${text}`)
    problem(`${label}: page error: ${text}`)
  })
  watchDialogs(context, page, current, line => { log.push(line); log.echo(`${label} ${line}`) })
  page.on('requestfailed', r => note(`[requestfailed] ${r.method()} ${r.url()} — ${r.failure()?.errorText ?? 'failed'}`))
  page.on('response', r => { if (r.status() >= 400) note(`[http ${r.status()}] ${r.request().method()} ${r.url()}`) })
}

const firstLine = err => String(err?.message ?? err).split('\n')[0]

/** Open the URL; false (logged as a problem) when it fails to load or answers HTTP 400 or more. */
async function load(page, url, timeout, label, { note, problem }) {
  let response
  try {
    response = await page.goto(url, { waitUntil: 'load', timeout })
  } catch (err) {
    note(`[load failed] ${firstLine(err)}`)
    problem(`${label}: page failed to load: ${firstLine(err)}`)
    return false
  }
  if (response && response.status() >= 400) {
    note(`[load failed] HTTP ${response.status()} for ${url}`)
    problem(`${label}: page failed to load: HTTP ${response.status()} for ${url}`)
    return false
  }
  return true
}

/** The name and output checks shot and record share; record's are stricter (see checkRecordOutput). */
function checkName(name) {
  if (!name || !/^[\w.-]+$/.test(name)) throw new Exit(EXIT.usage, '--name is required: letters, digits, ".", "_" or "-"')
  return name
}

/** The real path a folder would have: its nearest existing ancestor's real path, then the rest. Null when a link in it can't be resolved. */
function realTarget(dir) {
  const rest = []
  let d = resolve(dir)
  for (;;) {
    let exists = true
    try { lstatSync(d) } catch { exists = false }
    if (exists) { try { return join(realpathSync(d), ...rest) } catch { return null } }
    if (d === dirname(d)) return join(d, ...rest)
    rest.unshift(basename(d))
    d = dirname(d)
  }
}

/**
 * Where record may write in the project: the git top level of the current folder, unless that is / or the home folder;
 * outside git the folder itself, unless it is / or the home folder or others may write to it.
 */
export function projectRoot({ cwd = process.cwd(), home = homedir(), owned = ownedByMe, platform = process.platform, findTop = gitTop } = {}) {
  const real = realOrResolved(cwd)
  const wide = dir => dir === dirname(dir) || dir === realOrResolved(home)
  const top = findTop(real, owned)
  // a dotfiles repo at home (or a .git at /) would make all of it a project: no root then
  if (top) return wide(top) ? null : top
  if (wide(real)) return null
  // a shared folder (/tmp, /var/tmp, /dev/shm) isn't a project: anyone may write there
  if (platform !== 'win32') {
    try { if (statSync(real).mode & 0o022) return null } catch { return null }
  }
  return real
}

/**
 * A temp folder counts for `real` only below its first folder, and only when that folder is a real directory (not a
 * link) that we own and only we can read, write or enter (no group or other bits), as the agent's own scratchpad folder (e.g. /tmp/claude-1000, mode 700) is.
 */
export function trustedTemp(real, tempRoot, { owned = ownedByMe, platform = process.platform } = {}) {
  if (!real.startsWith(tempRoot.endsWith(sep) ? tempRoot : tempRoot + sep)) return false
  const first = join(tempRoot, relative(tempRoot, real).split(sep)[0])
  let st
  try { st = lstatSync(first) } catch { return false }
  if (!st.isDirectory()) return false
  if (platform === 'win32') return true
  return owned(first, st) && (st.mode & 0o077) === 0
}

const defaultTemps = () => [tmpdir(), process.platform === 'win32' ? null : '/tmp']

/** record's name and --out checks, run before any browser: no ".." in the name, and --out (by real path) in the project root or a trusted temp folder. */
export function checkRecordOutput(name, out, { cwd = process.cwd(), home = homedir(), temps = defaultTemps(), owned = ownedByMe, platform = process.platform } = {}) {
  checkName(name)
  if (name.includes('..')) throw new Exit(EXIT.usage, `--name may not hold "..": ${name}`)
  if (!out) throw new Exit(EXIT.usage, '--out <dir> is required')
  const real = realTarget(out)
  if (!real) throw new Exit(EXIT.usage, `--out ${out} goes through a link that doesn't resolve; refused`)
  const root = projectRoot({ cwd, home, owned, platform })
  if (root && (real === root || real.startsWith(root.endsWith(sep) ? root : root + sep))) return resolve(out)
  const tempRoots = [...new Set(temps.filter(t => t && existsSync(t)).map(realOrResolved))]
  if (tempRoots.some(t => trustedTemp(real, t, { owned, platform }))) return resolve(out)
  throw new Exit(EXIT.usage, `--out ${out} is outside the project and the temp folder; refused. Allowed: the git top level of the current folder (${root ?? 'none: a git top level or current folder that is / or the home folder, or a current folder others may write to, does not count'}), or a folder below the temp folder's own private folder (yours, a real folder, open to no one else, like the scratchpad)`)
}

/** A folder record writes into: refused when it exists as anything but a real directory (a link, a file). */
function realDir(dir) {
  let st
  try { st = lstatSync(dir) } catch { return dir }
  if (!st.isDirectory()) throw new Exit(EXIT.usage, `${dir} exists and is not a real folder (a link?); refused`)
  return dir
}

/** A file record writes: refused when it exists as a link or anything but a regular file; a regular file is removed for the fresh write. */
function freshFile(file, { remove = true } = {}) {
  let st
  try { st = lstatSync(file) } catch { return file }
  if (!st.isFile()) throw new Exit(EXIT.usage, `${file} exists and is not a regular file (a link?); refused`)
  if (remove) unlinkSync(file)
  return file
}

async function shot(opts) {
  const [target, ...rest] = opts._
  if (!target || rest.length) throw new Exit(EXIT.usage, 'shot takes one URL or file (see --help)')
  const url = checkUrl(target)
  checkName(opts.name)
  if (!opts.out) throw new Exit(EXIT.usage, '--out <dir> is required')
  const widths = list(opts.widths, '390,1280').map(w => number(w, 0, 'a width', 200, 4000))
  const themes = list(opts.themes, 'light,dark')
  for (const t of themes) if (!['light', 'dark'].includes(t)) throw new Exit(EXIT.usage, `theme must be light or dark, got ${t}`)
  const height = number(opts.height, 800, '--height', 200, 4000)
  const timeout = number(opts.timeout, 30000, '--timeout', 100, 600000)
  const steps = opts.steps ? readSteps(opts.steps) : []
  const threshold = number(opts.threshold, 0.001, '--threshold', 0, 1)
  const out = resolve(opts.out)
  mkdirSync(out, { recursive: true })

  const { browser, found } = await launch(opts.project ?? process.cwd())
  console.log(`Using ${found.source} Playwright ${found.name}@${found.version}${found.via ? ` (via ${found.via})` : ''}`)
  const log = boundedLog()
  const problems = problemList()
  const written = []
  const note = text => log.push(redact(clip(text)))
  const problem = text => problems.push(redact(clip(text)))
  const logFile = join(out, `${opts.name}-console.txt`)
  try {
    for (const width of widths) {
      for (const theme of themes) {
        const label = `${width} ${theme}`
        note(`== ${opts.name} ${width}px ${theme} — ${url}`)
        let context
        try {
          context = await browser.newContext({ viewport: { width, height }, colorScheme: theme, deviceScaleFactor: 1 })
          const page = await context.newPage()
          let at = { label: 'load' }
          watchPage(context, page, label, () => at, { log, note, problem })
          if (!await load(page, url, timeout, label, { note, problem })) continue
          try {
            for (const [i, step] of steps.entries()) {
              at = { label: `step ${i + 1}`, step }
              await runStep(page, step, url, timeout)
            }
            at = { label: 'after steps' }
            if (opts['wait-for']) await page.waitForSelector(opts['wait-for'], { state: 'visible', timeout })
          } catch (err) {
            note(`[state failed] ${firstLine(err)}`)
            problem(`${label}: couldn't reach the state: ${firstLine(err)}`)
            continue
          }
          const file = join(out, `${opts.name}-${width}-${theme}.png`)
          await page.screenshot({ path: file, fullPage: !opts['viewport-only'], animations: 'disabled', mask: opts.mask.map(sel => page.locator(sel)), timeout })
          written.push(file)
          console.log(`wrote ${file}`)
        } catch (err) {
          note(`[shot failed] ${firstLine(err)}`)
          problem(`${label}: shot failed: ${firstLine(err)}`)
        } finally {
          await context?.close().catch(() => {})
        }
      }
    }
  } finally {
    await browser.close().catch(() => {})
    writeFileSync(logFile, log.join('\n') + '\n')
    console.log(`wrote ${logFile}`)
    log.echoSummary()
  }
  console.log(`${written.length} of ${widths.length * themes.length} screenshots taken`)
  let code = EXIT.ok
  if (problems.length) {
    reportProblems(problems, logFile)
    code = EXIT.failed
  } else console.log('No load failures, console errors or page errors.')
  if (opts.compare) {
    // only this run's shots: other names and sizes in either folder aren't this run's business
    const only = widths.flatMap(w => themes.map(t => `${opts.name}-${w}-${t}.png`))
    const c = await compare({ _: [opts.compare, out], threshold, project: opts.project, only })
    if (c !== EXIT.ok) code = c
  }
  return code
}

// ---------- record

const RECORD_MAX = 30000
const FRAMES_MAX = 50
const RECORDINGS_MAX = 8
const DEFAULT_FRAMES = [0, 250, 500, 1000, 2000]
const sleepUntil = when => new Promise(ok => setTimeout(ok, Math.max(0, when - Date.now())))
/** Sleep until `when` or until `early` settles, whichever is first, leaving no timer behind. */
const sleepUntilOr = (when, early) => new Promise(ok => {
  const timer = setTimeout(ok, Math.max(0, when - Date.now()))
  early.then(() => { clearTimeout(timer); ok() })
})
// a test seam: JBIT_CAPTURE_RECORD_CAP_MS can only lower the cap
const recordCap = () => { const n = Number(process.env.JBIT_CAPTURE_RECORD_CAP_MS); return n > 0 ? Math.min(RECORD_MAX, n) : RECORD_MAX }

/** The message for a Playwright without ffmpeg, naming the command that installs it. */
function ffmpegMessage(found, msg) {
  const fix = found.source === 'cache'
    ? `the JBIT cache at ${dirname(found.browsers)} has no ffmpeg; with the user's yes run: node ${sq(SELF)} install`
    : `the project's Playwright has no ffmpeg; with the user's yes run \`npx playwright install ffmpeg\` in the project`
  return `record needs Playwright's ffmpeg to write video, and none was found: ${fix}\nNothing was written.\n\n${msg.split('\n')[0]}`
}

async function record(opts) {
  const [target, ...rest] = opts._
  if (!target || rest.length) throw new Exit(EXIT.usage, 'record takes one URL or file (see --help)')
  const url = checkUrl(target)
  const projectDir = opts.project ?? process.cwd()
  const out = checkRecordOutput(opts.name, opts.out)
  if (!opts.steps) throw new Exit(EXIT.usage, 'record needs --steps <file.json>: the actions to film')
  const widths = [...new Set(list(opts.widths, '390,1280').map(w => number(w, 0, 'a width', 200, 4000)))]
  const themes = [...new Set(list(opts.themes, 'light,dark'))]
  for (const t of themes) if (!['light', 'dark'].includes(t)) throw new Exit(EXIT.usage, `theme must be light or dark, got ${t}`)
  if (widths.length * themes.length > RECORDINGS_MAX) throw new Exit(EXIT.usage, `${widths.length} widths x ${themes.length} themes is ${widths.length * themes.length} recordings; keep it to ${RECORDINGS_MAX}`)
  const height = number(opts.height, 800, '--height', 200, 4000)
  const timeout = number(opts.timeout, 30000, '--timeout', 100, 600000)
  const cap = recordCap()
  const hold = number(opts.hold, 1000, '--hold', 0, RECORD_MAX)
  const explicit = opts.frames !== undefined
  const asked = explicit ? list(opts.frames, '') : []
  if (asked.length > FRAMES_MAX) throw new Exit(EXIT.usage, `--frames has ${asked.length} times; keep it to ${FRAMES_MAX}`)
  const frames = explicit ? [...new Set(asked.map(f => Math.round(number(f, 0, 'a --frames time', 0, RECORD_MAX))))].sort((a, b) => a - b) : DEFAULT_FRAMES
  if (!frames.length) throw new Exit(EXIT.usage, '--frames needs at least one time in ms')
  const steps = readSteps(opts.steps)
  const logFile = join(out, `${opts.name}-console.txt`)
  const framesDir = join(out, 'frames')
  const stems = widths.flatMap(w => themes.map(t => `${opts.name}-${w}-${t}`))
  // nothing record writes may be a link (or a folder in a file's place): refused before any browser
  freshFile(logFile, { remove: false })
  realDir(framesDir)
  for (const stem of stems) {
    freshFile(join(out, `${stem}.webm`), { remove: false })
    for (const ms of frames) freshFile(join(framesDir, `${stem}-${ms}ms.png`), { remove: false })
  }

  const { browser, found } = await launch(projectDir)
  console.log(`Using ${found.source} Playwright ${found.name}@${found.version}${found.via ? ` (via ${found.via})` : ''}`)
  const log = boundedLog()
  const problems = problemList()
  const written = []
  const note = text => log.push(redact(clip(text)))
  const problem = text => problems.push(redact(clip(text)))
  // Playwright names its videos itself: they land here and are copied under our names once the context closes
  const videoTmp = mkdtempSync(join(tmpdir(), 'jbit-record-'))
  // a crash (an uncaught error inside Playwright, say) or a signal still removes the temp folder
  const cleanup = () => { try { rmSync(videoTmp, { recursive: true, force: true }) } catch {} }
  process.on('exit', cleanup)
  const onSignal = signal => {
    const code = signal === 'SIGINT' ? 130 : 143
    setTimeout(() => process.exit(code), 2000).unref()
    browser.close().catch(() => {}).finally(() => process.exit(code))
  }
  process.once('SIGINT', onSignal)
  process.once('SIGTERM', onSignal)
  // a test seam: an uncaught error this many ms in, to prove the exit cleanup
  const crashAfter = Number(process.env.JBIT_CAPTURE_TEST_CRASH_MS)
  if (crashAfter > 0) setTimeout(() => { throw new Error('test crash (JBIT_CAPTURE_TEST_CRASH_MS)') }, crashAfter)
  let noFfmpeg = false
  try {
    for (const width of widths) {
      for (const theme of themes) {
        const label = `${width} ${theme}`
        const stem = `${opts.name}-${width}-${theme}`
        note(`== ${opts.name} ${width}px ${theme} — ${url} (recording)`)
        let context
        let page
        let keep = false
        try {
          try {
            context = await browser.newContext({ viewport: { width, height }, colorScheme: theme, deviceScaleFactor: 1, recordVideo: { dir: videoTmp, size: { width, height } } })
            page = await context.newPage()
          } catch (err) {
            const msg = String(err?.message ?? err)
            if (/ffmpeg/i.test(msg)) { noFfmpeg = true; throw new Exit(EXIT.launch, ffmpegMessage(found, msg)) }
            throw err
          }
          const deadline = Date.now() + cap
          // an earlier run's video and stills for this width and theme go first, so none mixes with this run's
          freshFile(join(out, `${stem}.webm`))
          if (existsSync(realDir(framesDir))) {
            for (const f of readdirSync(framesDir)) if (f.startsWith(`${stem}-`) && /^\d+ms\.png$/.test(f.slice(stem.length + 1))) unlinkSync(join(framesDir, f))
          }
          let at = { label: 'load' }
          watchPage(context, page, label, () => at, { log, note, problem })
          if (!await load(page, url, Math.min(timeout, deadline - Date.now()), label, { note, problem })) continue
          keep = true
          const t0 = Date.now()
          let stopAt = Infinity
          let stop
          const stopped = new Promise(ok => { stop = ok })
          const stills = (async () => {
            for (const ms of frames) {
              const when = t0 + ms
              // a default time outside the recording is only noted; a time asked for with --frames that isn't taken fails the run
              const miss = why => {
                note(`[frame] ${ms}ms not taken: ${why}`)
                if (explicit) problem(`${label}: still at ${ms}ms not taken: ${why}`)
              }
              // a still waiting when the recording stops wakes and is skipped: it never holds the recording open
              await sleepUntilOr(Math.min(when, deadline), stopped)
              if (when > Math.min(stopAt, deadline)) { miss(when > deadline ? `past the ${cap / 1000} s recording cap` : 'after the recording stopped'); continue }
              const file = join(framesDir, `${stem}-${ms}ms.png`)
              try {
                const png = await page.screenshot({ mask: opts.mask.map(sel => page.locator(sel)), timeout: Math.max(100, Math.min(stopAt, deadline) - Date.now()) })
                mkdirSync(realDir(framesDir), { recursive: true })
                writeFileSync(freshFile(file), png, { flag: 'wx' })
                written.push(file)
                note(`[frame] ${ms}ms (taken at ${Date.now() - t0}ms)`)
              } catch (err) {
                if (err instanceof Exit) throw err
                note(`[frame failed] ${ms}ms: ${firstLine(err)}`)
                problem(`${label}: still at ${ms}ms failed: ${firstLine(err)}`)
              }
            }
          })()
          // a refusal inside the stills (a folder or file swapped for a link mid-run) is awaited below, never left unhandled
          stills.catch(() => {})
          let capTimer
          const capped = new Promise(ok => { capTimer = setTimeout(() => ok('cap'), Math.max(0, deadline - Date.now())) })
          const drive = (async () => {
            for (const [i, step] of steps.entries()) {
              at = { label: `step ${i + 1}`, step }
              await runStep(page, step, url, Math.max(100, Math.min(timeout, deadline - Date.now())))
            }
            at = { label: 'after steps' }
            if (opts['wait-for']) await page.waitForSelector(opts['wait-for'], { state: 'visible', timeout: Math.max(100, Math.min(timeout, deadline - Date.now())) })
          })()
          try {
            if (await Promise.race([drive, capped]) === 'cap') {
              drive.catch(() => {})
              note(`[state failed] the steps ran past the ${cap / 1000} s recording cap`)
              problem(`${label}: the steps ran past the ${cap / 1000} s recording cap`)
            }
          } catch (err) {
            note(`[state failed] ${firstLine(err)}`)
            problem(`${label}: couldn't reach the state: ${firstLine(err)}`)
          } finally { clearTimeout(capTimer) }
          const last = Date.now()
          // explicit frames keep the recording going until the last one; default frames only fill the recording
          stopAt = Math.min(deadline, Math.max(last + hold, explicit ? t0 + frames.at(-1) : 0))
          note(`[recording] steps done at ${last - t0}ms, stopped at ${stopAt - t0}ms`)
          await sleepUntil(stopAt)
          stop()
          await stills
        } catch (err) {
          if (err instanceof Exit) throw err
          note(`[record failed] ${firstLine(err)}`)
          problem(`${label}: record failed: ${firstLine(err)}`)
        } finally {
          const video = page?.video()
          await context?.close().catch(() => {})
          if (video) {
            const file = join(out, `${stem}.webm`)
            try {
              if (keep) {
                copyFileSync(await video.path(), freshFile(file), constants.COPYFILE_EXCL)
                written.push(file)
                console.log(`wrote ${file}`)
              }
            } catch (err) {
              note(`[video failed] ${firstLine(err)}`)
              problem(`${label}: saving the video failed: ${firstLine(err)}`)
            }
            await video.delete().catch(() => {})
          }
        }
      }
    }
  } finally {
    await browser.close().catch(() => {})
    cleanup()
    process.off('exit', cleanup)
    process.off('SIGINT', onSignal)
    process.off('SIGTERM', onSignal)
    try { if (lstatSync(framesDir).isDirectory() && !readdirSync(framesDir).length) rmdirSync(framesDir) } catch {}
    if (!noFfmpeg) {
      mkdirSync(out, { recursive: true })
      writeFileSync(freshFile(logFile), log.join('\n') + '\n', { flag: 'wx' })
      console.log(`wrote ${logFile}`)
    }
    log.echoSummary()
  }
  const videos = written.filter(f => f.endsWith('.webm')).length
  console.log(`${videos} of ${stems.length} recordings and ${written.length - videos} stills written (stills in ${framesDir})`)
  if (problems.length) {
    reportProblems(problems, logFile)
    return EXIT.failed
  }
  console.log('No load failures, console errors or page errors.')
  return EXIT.ok
}

// ---------- compare

function pngs(dir) {
  if (!existsSync(dir) || !statSync(dir).isDirectory()) throw new Exit(EXIT.usage, `not a folder: ${dir}`)
  return readdirSync(dir).filter(n => n.toLowerCase().endsWith('.png')).sort()
}

/** Runs in the page: draw both images on canvases and count pixels whose RGBA differ. */
function diffInPage([a, b]) {
  const load = src => new Promise((ok, fail) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => fail(new Error('not a readable PNG')); i.src = src })
  return Promise.all([load(a), load(b)]).then(([x, y]) => {
    const size = { a: [x.naturalWidth, x.naturalHeight], b: [y.naturalWidth, y.naturalHeight] }
    if (size.a[0] !== size.b[0] || size.a[1] !== size.b[1]) return { sizeChanged: true, size, total: Math.max(size.a[0] * size.a[1], size.b[0] * size.b[1]) }
    const [w, h] = size.a
    const data = img => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); g.drawImage(img, 0, 0); return g.getImageData(0, 0, w, h).data }
    const p = data(x)
    const q = data(y)
    let diff = 0
    for (let i = 0; i < p.length; i += 4) if (p[i] !== q[i] || p[i + 1] !== q[i + 1] || p[i + 2] !== q[i + 2] || p[i + 3] !== q[i + 3]) diff++
    return { sizeChanged: false, size, total: w * h, diff }
  })
}

async function compare(opts) {
  const [beforeDir, afterDir, ...rest] = opts._
  if (!beforeDir || !afterDir || rest.length) throw new Exit(EXIT.usage, 'compare takes two folders: <before-dir> <after-dir>')
  const threshold = number(opts.threshold, 0.001, '--threshold', 0, 1)
  const keep = n => !opts.only || opts.only.includes(n)
  const before = pngs(beforeDir).filter(keep)
  const after = pngs(afterDir).filter(keep)
  const both = before.filter(n => after.includes(n))
  const onlyBefore = before.filter(n => !after.includes(n))
  const onlyAfter = after.filter(n => !before.includes(n))
  console.log(`Comparing ${resolve(beforeDir)} (before) with ${resolve(afterDir)} (after), threshold ${threshold}`)
  let over = 0
  if (both.length) {
    const { browser } = await launch(opts.project ?? process.cwd())
    try {
      const page = await browser.newPage()
      await page.setContent('<!doctype html><title>compare</title>')
      for (const name of both) {
        const url = dir => `data:image/png;base64,${readFileSync(join(dir, name)).toString('base64')}`
        let r
        try { r = await page.evaluate(diffInPage, [url(beforeDir), url(afterDir)]) } catch (err) {
          console.log(`error      ${name}: ${String(err?.message ?? err).split('\n')[0]}`)
          over++
          continue
        }
        const fraction = r.sizeChanged ? 1 : r.diff / r.total
        const changed = r.sizeChanged || r.diff > 0
        if (fraction > threshold) over++
        const detail = r.sizeChanged
          ? `size ${r.size.a.join('x')} -> ${r.size.b.join('x')}, fraction 1`
          : `fraction ${fraction.toFixed(6)} (${r.diff} of ${r.total} px)`
        console.log(`${(changed ? 'changed' : 'unchanged').padEnd(10)} ${name}: ${detail}${fraction > threshold ? ' — over threshold' : ''}`)
      }
    } finally {
      await browser.close()
    }
  }
  for (const n of onlyBefore) console.log(`missing from after: ${n}`)
  for (const n of onlyAfter) console.log(`only in after:  ${n}`)
  if (!both.length) console.log('No PNG is in both folders.')
  if (over || onlyBefore.length) {
    if (over) console.error(`FAILED: ${over} of ${both.length} image(s) changed more than the threshold ${threshold}`)
    if (onlyBefore.length) console.error(`FAILED: ${onlyBefore.length} image(s) in before are missing from after: ${onlyBefore.join(', ')}`)
    return EXIT.failed
  }
  console.log(`${both.length} image(s) compared; none over the threshold ${threshold}`)
  return EXIT.ok
}

// ---------- install

function run(cmd, args, env) {
  return new Promise(ok => {
    const child = spawn(cmd, args, { stdio: 'inherit', env: { ...process.env, ...env } })
    child.on('error', err => ok({ code: -1, error: err }))
    child.on('close', code => ok({ code }))
  })
}

/** npm as a command plus args, never through a shell: on Windows the npm-cli.js beside node. */
function npm() {
  if (process.platform !== 'win32') return ['npm', []]
  const cli = join(dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npm-cli.js')
  return [process.execPath, [cli]]
}

async function install() {
  const cache = cacheDir()
  const lib = join(cache, 'lib')
  const browsers = join(cache, 'browsers')
  mkdirSync(lib, { recursive: true })
  console.log(`Installing ${PACKAGE}@${PIN} into ${lib}`)
  const [npmCmd, npmArgs] = npm()
  const a = await run(npmCmd, [...npmArgs, 'i', '--prefix', lib, '--no-save', '--no-package-lock', '--ignore-scripts', '--no-audit', '--no-fund', `${PACKAGE}@${PIN}`])
  if (a.code !== 0) throw new Exit(EXIT.install, `npm install of ${PACKAGE}@${PIN} failed${a.error ? `: ${a.error.message}` : ` (exit ${a.code})`}`)
  const cli = join(lib, 'node_modules', PACKAGE, 'cli.js')
  if (!existsSync(cli)) throw new Exit(EXIT.install, `npm finished but ${cli} is missing`)
  console.log(`Installing the Chromium headless shell into ${browsers}`)
  // ws's optional bufferutil and utf-8-validate would resolve unbounded in this child, which confine() can't reach
  const b = await run(process.execPath, [cli, 'install', '--only-shell', 'chromium'], { PLAYWRIGHT_BROWSERS_PATH: browsers, WS_NO_BUFFER_UTIL: '1', WS_NO_UTF_8_VALIDATE: '1' })
  if (b.code !== 0) throw new Exit(EXIT.install, `the Chromium headless shell install failed${b.error ? `: ${b.error.message}` : ` (exit ${b.code})`}`)
  // the launch check runs against the cache, whatever the project holds
  const found = findPlaywright(join(cache, 'no-project'), cache)
  if (found.source !== 'cache') throw new Exit(EXIT.install, `install finished but the cache at ${cache} is incomplete`)
  process.env.PLAYWRIGHT_BROWSERS_PATH = browsers
  const pw = await importPlaywright(found)
  let browser
  try { browser = await pw.chromium.launch({ headless: true }) } catch (err) {
    const msg = String(err?.message ?? err)
    if (/missing dependencies|shared libraries|install-deps/i.test(msg)) {
      throw new Exit(EXIT.launch, `Installed, but Chromium won't launch: this system is missing libraries it needs.\nInstalling them needs root, so this script does not do it. Ask the user to run:\n  ${installDepsCommand()}\n\n${msg.split('\n').slice(0, 12).join('\n')}`)
    }
    throw new Exit(EXIT.launch, `Installed, but Chromium won't launch:\n${msg}`)
  }
  await browser.close()
  console.log(`Installed and launched: ${PACKAGE}@${found.version}, browsers in ${browsers}`)
  return EXIT.ok
}

// ---------- main

export async function main(argv) {
  const opts = parseArgs(argv)
  if (opts.help || opts.h || !opts._.length) { console.log(HELP); return opts._.length || opts.help || opts.h ? EXIT.ok : EXIT.usage }
  const [cmd, ...args] = opts._
  opts._ = args
  if (cmd === 'shot') return shot(opts)
  if (cmd === 'record') return record(opts)
  if (cmd === 'compare' || cmd === '--compare') return compare(opts)
  if (cmd === 'install' || cmd === '--install') return install()
  if (cmd === 'where' || cmd === '--where') {
    const found = findPlaywright(opts.project ?? process.cwd())
    if (found.source) { console.log(describe(found)); return EXIT.ok }
    console.error(describe(found))
    return EXIT.noPlaywright
  }
  throw new Exit(EXIT.usage, `unknown command ${cmd} (see --help)`)
}

const realOrSame = file => { try { return realpathSync(file) } catch { return resolve(file) } }
if (process.argv[1] && realOrSame(process.argv[1]) === realOrSame(SELF)) {
  // `--compare a b` with no command means compare
  const argv = process.argv.slice(2)
  if (argv[0] === '--compare') argv[0] = 'compare'
  main(argv).then(code => { process.exitCode = code }, err => {
    if (err instanceof Exit) { console.error(err.message); process.exitCode = err.code } else { console.error(err?.stack ?? err); process.exitCode = EXIT.failed }
  })
}
