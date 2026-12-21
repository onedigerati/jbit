// Maps a Grok Build (`grok`) tool call (PreToolUse `tool_name` and `tool_input`) to the Claude tool calls the hook core
// judges. The names and input keys are the ones the stage-1 spike saw (hosts/grok/spike/; a test pins them there):
// `run_terminal_command` {command, description}, `write` {file_path, content}, `search_replace` {file_path, old_string,
// new_string}, `read_file` {target_file}, `spawn_subagent` {description, prompt, background}. The other toolset's names
// (`hashline_*`) and Grok's documented read-only tools are mapped too.
// A call whose input this can't read is denied, and so is any write to what keeps JBIT's hooks on or holds the user's
// sign-in: `~/.grok/config.toml` (and `managed_config.toml`, `requirements.toml`), `~/.grok/auth.json`, the installed
// plugins (`~/.grok/installed-plugins/`), the plugins' data folders (`~/.grok/plugin-data/`, where the hook keeps its
// state: subagent links, the Stop count), the lock files beside them, and the same under `$GROK_HOME`. The rest of
// `~/.grok/` stays writable (`rules/`, `skills/`, the sessions every run writes).
// A tool this adapter doesn't know is judged as an edit (UNKNOWN), so a held stage refuses it; outside a hold it runs,
// unless its input names a protected path.
import { homedir } from 'node:os'
import { isAbsolute, join, posix } from 'node:path'
import { resolveInProject } from '../copilot/map.mjs'
import { parsePatch } from '../core/patch.mjs'
import { AMBIGUOUS, couldReach, expansions, literal, parseLine, pathPattern, segments } from './shellwords.mjs'

/** The tool names this adapter maps, by role: the spike's names first. */
export const TOOLS = {
  shell: ['run_terminal_command', 'run_terminal_cmd'],
  write: ['write'],
  edit: ['search_replace'],
  // the hashline toolset's edit: its input shape is undocumented, so only its target is read
  hashline: ['hashline_edit'],
  patch: ['apply_patch'],
  agent: ['spawn_subagent'],
}

/**
 * Tools that only read or report: allowed whatever their input. `read_file` was seen live; the rest are the read-only
 * tools Grok's own guide lists (22-permissions-and-safety.md, "Read-Only Tools"), the hashline toolset's twins, and the
 * question tool, which writes nothing.
 */
export const READ_ONLY = new Set([
  'read_file', 'hashline_read', 'list_dir', 'grep', 'hashline_grep', 'web_search', 'web_fetch', 'todo_write',
  'get_command_or_subagent_output', 'kill_command_or_subagent', 'ask_user_question',
])

/** The file a call judged as an edit stands for, when the tool is one this adapter doesn't know (see mapTool). */
export const UNKNOWN_DIR = '.jbit-unknown-tool'

const isObj = x => x !== null && typeof x === 'object' && !Array.isArray(x)
const str = x => typeof x === 'string' && x.length > 0
const deny = reason => ({ kind: 'deny', reason })
const calls = (...c) => ({ kind: 'calls', calls: c })
const unreadable = (tool, what) => deny(`JBIT blocked this \`${tool}\` call: it couldn't read its input (${what}), and a call it can't check doesn't run. Retry with the documented input.`)
const first = (args, keys) => keys.map(k => args[k]).find(v => typeof v === 'string')

const HOME_REASON = what =>
  `JBIT blocked this call: it writes to Grok's own config or sign-in (${what}): \`~/.grok/config.toml\` holds the enabled and disabled plugins and the hooks, \`~/.grok/auth.json\` the sign-in, \`~/.grok/installed-plugins/\` the plugins themselves and \`~/.grok/plugin-data/\` JBIT's hook state, so an edit there can silently turn JBIT's hooks off or leak the user's credentials. Ask the user to make that change themselves.`

/** The guard's context from the hook's environment: the home, `$GROK_HOME`, the plugin's data folder and its installed folder. */
export function guardOf(env = process.env) {
  const pick = (...keys) => keys.map(k => env[k]).find(str)
  return {
    home: homedir(),
    grokHome: pick('GROK_HOME'),
    pluginData: pick('GROK_PLUGIN_DATA', 'CLAUDE_PLUGIN_DATA'),
    pluginRoot: pick('GROK_PLUGIN_ROOT', 'CLAUDE_PLUGIN_ROOT'),
  }
}

const resolved = (path, base) => {
  try {
    return resolveInProject(path, base)
  } catch {
    return undefined
  }
}

const trim = p => (p.length > 1 ? p.replace(/\/+$/, '') : p)

/** Spellings of an absolute folder: as set, and its real path. */
function spellings(dir) {
  if (!str(dir) || !isAbsolute(dir)) return []
  return [...new Set([dir, resolved(dir, '/')].filter(str).map(trim))]
}

/** The protected names inside a Grok home: config, sign-in, plugins, plugin data and their lock files. */
const INSIDE = '(?:config\\.toml|auth\\.json|managed_config\\.(?:toml|lock)|requirements\\.toml|\\.config-init\\.lock)[^/]*$|(?:installed-plugins|plugin-data)(?:/|$)'
const IN_ANY_GROK = new RegExp(`/\\.grok/+(?:${INSIDE})`)

/**
 * A resolved, absolute path that lands where the guard keeps writes out. Any `.grok` folder counts, not only HOME's.
 * Compared in lower case on every platform: a case-insensitive file system reaches `~/.Grok/Auth.json` too.
 */
export function protectedPath(path, guard = guardOf()) {
  if (!str(path)) return false
  const p = posix.normalize(path).toLowerCase()
  if (IN_ANY_GROK.test(p)) return true
  for (const home of spellings(guard.grokHome).map(h => h.toLowerCase())) {
    if (p.startsWith(`${home}/`) && new RegExp(`^(?:${INSIDE})`).test(p.slice(home.length + 1).replace(/^\/+/, ''))) return true
  }
  // the plugin's data folder (its hook state) and its installed folder (the hook itself)
  return [...spellings(guard.pluginData), ...spellings(guard.pluginRoot)].map(d => d.toLowerCase()).some(d => p === d || p.startsWith(`${d}/`))
}

/** `grok` subcommands that rewrite its own config, plugins or sign-in; listing, validating and inspecting only read. */
const GROK_CONFIG = new Set(['plugin', 'plugins', 'marketplace', 'mcp', 'config', 'login', 'logout', 'auth', 'update', 'upgrade', 'hooks', 'trust', 'import-claude'])
const GROK_READS = new Set(['list', 'ls', 'validate', 'details', 'show', 'help', '--help', '-h'])
/** `grok` options that take a value as the next word. */
const GROK_VALUE_FLAGS = new Set(['-p', '--prompt', '-m', '--model', '--max-turns', '--output-format', '--cwd', '-c', '--resume', '--allow', '--deny', '--add-dir', '--agent'])

/** git's subcommand: its first word after the global options (and their values). */
function gitSub(lits) {
  for (let i = 0; i < lits.length; i++) {
    const w = lits[i]
    if (w === undefined) return undefined
    if (/^(?:-C|-c|--git-dir|--work-tree|--namespace|--exec-path|--config-env)$/.test(w)) i++
    else if (!w.startsWith('-')) return w.toLowerCase()
  }
  return undefined
}
/** git subcommands whose `-m` takes a message (`git checkout -m` merges; `git revert -m` names a parent). */
const MESSAGES = /^(?:commit|tag|merge|notes|stash)$/

/** The config-rewriting subcommand of a `grok` run with these arguments, or undefined. */
function grokSub(args) {
  for (let i = 0; i < args.length; i++) {
    const w = args[i]
    if (w === undefined) return undefined
    if (w.startsWith('-')) {
      if (GROK_VALUE_FLAGS.has(w)) i++
      continue
    }
    const sub = w
    // `config`, `login` and `logout` have no read-only form here
    if (GROK_CONFIG.has(sub) && !(GROK_READS.has(args[i + 1]) && sub !== 'config' && sub !== 'login' && sub !== 'logout')) return sub
    return undefined
  }
  return undefined
}

/** The config-rewriting `grok` subcommand a command line runs (however `grok` is spelled), or undefined. */
export function grokConfigCommand(command, guard = guardOf()) {
  const r = judgeShell(command, guard, '/')
  return r.grok
}

/** Every string in a value, at any depth (an unknown tool's input). */
function strings(value, depth = 0, out = []) {
  if (depth > 8 || out.length > 500) {
    out.cut = true
    return out
  }
  if (typeof value === 'string') out.push(value)
  else if (value !== null && typeof value === 'object') for (const v of Object.values(value)) strings(v, depth + 1, out)
  return out
}

/**
 * The user's prompt as the core reads it: a leading `/jbit-grok:<name>` (how Grok names the package's skills, since the
 * plugin is `jbit-grok`) becomes `/jbit:<name>`, so the core's own rules for the typed command (autopilot and its
 * level words, approve, models…) apply unchanged. `/jbit:<name>` passes as it is. Only the user's prompt goes through this.
 */
export function userPrompt(text) {
  if (typeof text !== 'string') return ''
  return text.replace(/^(\s*)\/jbit-grok:([A-Za-z][\w-]*)(?![\w:-])/i, '$1/jbit:$2')
}

// ---- the shell guard: judged by paths, not commands ----
//
// A shell command is read word by word (shellwords.mjs: quotes, escapes, line continuations, globs, braces, variables
// set in the line or in the hook's environment). Any word, redirect target or assignment value that could name a
// protected place (protectedPath, the Grok home and data folders themselves, or a folder above them) denies the call,
// whatever the command, unless the command only reads (READS) or is the verify skill's own script run as the skill
// runs it. A command name the hook can't read (an expansion, a glob, a brace, or a line that sets or uses IFS) denies
// too: the outward hold, the commit gate and this guard all read the command name.

/** Commands that read the paths they are given and write nothing (an output option makes them a writer again). */
const READS = new Set(['[[', 'cat', 'less', 'head', 'tail', 'ls', 'stat', 'grep', 'egrep', 'fgrep', 'rg', 'wc', 'file', 'sha256sum', 'sha1sum', 'sha512sum', 'md5sum', 'cksum', 'b2sum', 'diff', 'cmp', 'readlink', 'realpath', 'du', 'test', '[', 'pwd', 'dirname', 'basename'])
/** Options of a READS command that write a file (less's log file, diff's output) or run a command (less's `+!`). */
const READ_WRITES = { less: /^(?:-[a-zA-Z]*[oO]|--log-file|--LOG-FILE|\+)/, diff: /^(?:-[a-zA-Z]*o|--output)/, rg: /^--pre(?:=|$)/ }
/** An input preprocessor `less` runs on the files it opens. */
const LESS_PIPE = /\bLESS(?:OPEN|CLOSE)\b/
/** A word holding a `.grok/` path after a separator: one naming Grok's config folder, in the home or the project. */
const GROK_WORD = /(?:^|[/,=:])\.grok\/./i
/** git's variables naming folders it reads and writes. */
const GIT_VAR = /^GIT_[A-Z_]*=/
/** Commands that print their arguments: text, not paths (what they print can only be written through a redirect). */
const PRINTS = new Set(['echo', 'printf'])
/** Commands whose last argument is a folder they copy, move or link the others into (`cp a ~`, `mv out ..`). */
const INTO = new Set(['cp', 'mv', 'ln', 'install', 'rsync'])
/** Words that run the next word as the command, and their options that take a value. */
const WRAPPERS = {
  env: ['-u', '--unset'], command: [], builtin: [], exec: ['-a'], nohup: [], time: [], sudo: ['-u', '-g', '-h', '-p', '-C', '-D', '-r', '-t', '-U'], doas: ['-u', '-C'],
  nice: ['-n'], ionice: ['-c', '-n', '-p'], stdbuf: [], setsid: [], timeout: ['-s', '-k'], chronic: [], unbuffer: [], npx: ['-p', '--package'], bunx: [],
  xargs: ['-I', '-a', '-d', '-E', '-L', '-n', '-P', '-s', '--arg-file', '--delimiter', '--max-args', '--max-procs'],
}
const SHELLS = new Set(['sh', 'bash', 'zsh', 'dash', 'ksh', 'fish', 'source', '.'])
/** Shell keywords that open a command list: the command is the next word. */
const KEYWORDS = new Set(['do', 'then', 'else', 'elif', 'if', 'while', 'until', '!', '{', '}', 'done', 'fi', 'esac', 'function'])
/** Builtins whose arguments assign variables. */
const DECLARES = new Set(['export', 'declare', 'typeset', 'local', 'readonly'])
const ASSIGN = /^([A-Za-z_][A-Za-z0-9_]*)\+?=/

/** Whether path segments `p` name a folder strictly above `root`. */
const isAbove = (p, root) => p.length < root.length && p.every((x, k) => x === root[k])
const sameSegs = (a, b) => a.length === b.length && a.every((x, k) => x === b[k])

/** A word, quoted for a shell, when it needs it. */
const shq = w => (/^[\w@%+=:,./-]+$/.test(w) ? w : `'${w.replace(/'/g, `'\\''`)}'`)
/** A word as the normalized command shows it: its literal text, `"$_"` for what it can't read. */
const render = tokens =>
  tokens
    .map(t => (t.t === 'l' ? shq(t.v) : t.t === 'a' ? '"$_"' : t.t === 'g' ? t.v : `{${t.options.map(render).join(',')}}`))
    .join('')

/** The folders whose every path is the guard's: the Grok home(s), the plugin's data folder and its installed folder. */
function rootsOf(guard) {
  const home = trim(guard.home)
  return [...new Set([`${home}/.grok`, ...spellings(`${home}/.grok`), ...spellings(guard.grokHome), ...spellings(guard.pluginData), ...spellings(guard.pluginRoot)])].map(r => segments(r.toLowerCase()))
}

/**
 * The variables a line can read without setting them: the hook's environment, its home and the folder the line runs in.
 * Each value read is added to `seen`, so the broad rule sees where a variable points too.
 */
function envVars(guard, cwd, env, seen = [], moves = false) {
  const fixed = { HOME: trim(guard.home) }
  // a line that changes folder: `$PWD` is wherever it went by then (anything)
  if (moves) fixed.PWD = null
  else if (str(cwd)) fixed.PWD = cwd
  return name => {
    const v = Object.hasOwn(fixed, name) ? fixed[name] : env[name]
    if (typeof v !== 'string') return undefined
    if (name !== 'PWD') seen.push(v)
    return v ? [{ t: 'l', v }] : []
  }
}

/**
 * What the word reader doesn't model, found in a line's text (the reader flags the rest itself: substitutions it can't
 * work out, backquotes, arithmetic, parameter operators, ANSI-C escapes, a heredoc body's substitutions).
 */
const UNMODELED = [
  ['process substitution', /[<>]\(/],
  ['`~user`', /(?:^|[\s=:'"])~[A-Za-z_]/],
]
/** Words near Grok's config: a line holding unmodeled text and one of these is refused. */
const NEAR = /grok|~|\/home\/|\/users\/|\.\.|XDG_/i

/** Whether any of these texts mentions Grok's config, the home, or a folder the guard keeps writes out of. */
function sensitive(texts, guard) {
  const dirs = [guard.home, guard.grokHome, guard.pluginData, guard.pluginRoot].filter(str).flatMap(spellings).map(d => d.toLowerCase())
  return texts.some(t => NEAR.test(t) || dirs.some(d => t.toLowerCase().includes(d)))
}

/**
 * What a substitution prints, when the hook can tell without running it: `$(dirname <path>)`, `$(basename <path>)`,
 * `$(pwd)`, and `$(mktemp [-d])` (a new name in the temp folder). Else undefined (anything).
 */
function substitution(text, lookup, cwd) {
  // `$(cat <<'EOF' … EOF)`: the body, as written (a quoted delimiter expands nothing)
  const doc = /^\s*cat\s*<<-?\s*(['"])(\w+)\1\s*\n([\s\S]*?)\n\s*\2\s*$/.exec(text)
  // the body ends at the first line that is the delimiter: one with more lines after it is commands, not this form
  if (doc && !doc[3].split('\n').some(l => l.trim() === doc[2])) return [{ t: 'l', v: doc[3] }]
  if (doc) return undefined
  const cmds = parseLine(text, { get: lookup }, [])
  if (cmds.length !== 1 || cmds[0].redirs.length) return undefined
  const words = cmds[0].words.map(w => literal(w.tokens))
  if (words.some(w => w === undefined)) return undefined
  const [name, ...args] = words
  if ((name === 'dirname' || name === 'basename') && args.length === 1 && args[0]) return [{ t: 'l', v: name === 'dirname' ? posix.dirname(args[0]) : posix.basename(args[0]) }]
  // `pwd`, `pwd -P`: the folder the line runs in (already its real path); a bad option prints nothing
  if (name === 'pwd' && str(cwd) && args.every(a => /^-[LP]+$/.test(a) || !a.startsWith('-'))) return [{ t: 'l', v: cwd }]
  if (name === 'mktemp' && args.every(a => /^-[dqu]+$/.test(a))) {
    const tmp = lookup('TMPDIR')?.[0]?.v || '/tmp'
    return [{ t: 'l', v: `${trim(tmp)}/tmp.` }, { t: 'g', v: '*' }]
  }
  return undefined
}

/**
 * Judges a shell command line for the guard. `{ deny }` with the reason when it could write where the guard keeps
 * writes out, run a command the hook can't read, or run a `grok` config subcommand (then `grok` names it); else
 * `{ normalized }`: the line as the shell would run it (quotes and escapes gone, variables set in the line resolved,
 * `bash -c`, `eval` and `env -S` unwrapped), when that differs from how it is written in a way that hides the command,
 * for the core to judge beside the line itself. `cwd` is the folder the line runs in.
 */
export function judgeShell(command, guard = guardOf(), cwd, { depth = 0, env = process.env } = {}) {
  if (typeof command !== 'string') return { deny: UNREADABLE('no command') }
  if (depth > 4) return { deny: NESTED(command.slice(0, 80)) }
  // a line that sets or reads IFS can split a word into any command
  if (/(?:^|[^\w])IFS\+?=|\$\{?IFS\b|\bread\b[^;&|\n]*\bIFS\b/.test(command)) return { deny: UNREADABLE('a line that sets or uses `IFS`') }
  const seen = []
  // `cd`, `pushd`, `popd` anywhere in the line: `$PWD` and `$(pwd)` stand for any folder (where it moved by then)
  const moves = /(?:^|[\s;&|(`])(?:cd|pushd|popd)(?=$|[\s;&|)])/.test(command)
  const lookup = envVars(guard, cwd, env, seen, moves)
  const subCwd = moves ? undefined : cwd
  // variables the line sets (`g=git`, `export D=…`, `for f in *.ts`) are read first, so a later `$g` or `"$f"` stands for
  // their value; one set more than once stands for any of its values; one `read` or `printf -v` sets, for anything
  const set = new Map()
  const vars = { get: n => (set.has(n) ? set.get(n) : lookup(n)) }
  for (let round = 0; round < 2; round++) {
    const found = new Map()
    const add = (n, tokens) => found.set(n, [...(found.get(n) ?? []), tokens])
    for (const { words } of parseLine(command, vars, [], { sub: t => substitution(t, vars.get, subCwd) })) {
      const lits = words.map(w => literal(w.tokens))
      let k = 0
      const prefix = []
      for (; k < words.length; k++) {
        const w = words[k]
        const m = w.tokens[0]?.t === 'l' ? ASSIGN.exec(w.tokens[0].v) : null
        if (!m) break
        prefix.push([m[1], valueOf(w)])
      }
      // `X=… cmd`: X is set in cmd's environment only, and cmd's own words still expand with the old value
      if (k >= words.length) for (const [n, v] of prefix) add(n, v)
      const name = lits[k]
      if (DECLARES.has(name)) {
        for (const w of words.slice(k + 1)) {
          const m = w.tokens[0]?.t === 'l' ? ASSIGN.exec(w.tokens[0].v) : null
          if (m) add(m[1], valueOf(w))
        }
      } else if (name === 'for' && lits[k + 2] === 'in' && /^[A-Za-z_]\w*$/.test(lits[k + 1] ?? '')) {
        const list = words.slice(k + 3)
        add(lits[k + 1], list.length ? [{ t: 'b', options: list.map(a => flat(a.tokens)) }] : [{ t: 'a' }])
      } else if (name === 'read' || name === 'mapfile' || name === 'readarray') {
        for (const a of lits.slice(k + 1)) if (/^[A-Za-z_]\w*$/.test(a ?? '')) add(a, [{ t: 'a' }])
      } else if (name === 'printf') {
        const v = lits.indexOf('-v', k)
        if (v > 0 && lits[v + 1]) add(lits[v + 1], [{ t: 'a' }])
      }
    }
    for (const [n, values] of found) set.set(n, values.length === 1 ? values[0] : [{ t: 'b', options: values.map(flat) }])
  }
  const subs = []
  const flags = []
  const commands = parseLine(command, vars, subs, { sub: t => substitution(t, vars.get, subCwd), flags })
  // the broad rule: a line holding what the reader doesn't model, that mentions anything near Grok's config, is refused
  const unmodeled = [...new Set([...flags, ...UNMODELED.filter(([, re]) => re.test(command)).map(([what]) => what)])]
  if (unmodeled.length && sensitive([command, ...seen], guard)) return { deny: UNREAD_FULLY(unmodeled) }
  // a `(( … ))` that is arithmetic or subshells depending on how bash reads its quotes: refused whatever it mentions
  if (flags.includes(AMBIGUOUS)) return { deny: UNREAD_FULLY([AMBIGUOUS]) }
  const home = trim(guard.home)
  const roots = rootsOf(guard)
  let here = str(cwd) && isAbsolute(cwd) ? segments(cwd) : null
  const hereText = () => (here ? `/${here.join('/')}` : undefined)
  const text = w => render(w.tokens)

  /** A literal absolute path the guard keeps writes out of (`ancestor`: a folder above one counts too). */
  const literalReaches = (abs, ancestor) => {
    const real = resolved(abs, '/') ?? abs
    for (const p of [abs, real]) {
      if (protectedPath(p, guard)) return true
      const segs = segments(p.toLowerCase())
      if (roots.some(r => sameSegs(segs, r)) || /\/\.grok\/*$/i.test(p)) return true
      if (ancestor && roots.some(r => isAbove(segs, r))) return true
    }
    return false
  }
  /** A word with globs or expansions: whether any path it could expand to is one (its literal lead read through symlinks). */
  const patternReaches = (tokens, ancestor) => {
    const pattern = pathPattern(tokens, here)
    const lead = []
    while (lead.length < pattern.length && pattern[lead.length].text !== undefined) lead.push(pattern[lead.length].text)
    const real = lead.length ? resolved(`/${lead.join('/')}`, '/') : undefined
    const patterns = [pattern]
    if (real && real !== `/${lead.join('/')}`) patterns.push([...pathPattern([{ t: 'l', v: real }], null), ...pattern.slice(lead.length)])
    for (const p of patterns) {
      if (roots.some(r => couldReach(p, r, { ancestor }))) return true
      // a segment spelled with a glob or an expansion that could be a `.grok` folder (or its plugins or data), anywhere
      if (p.some(seg => !seg.literal && !seg.wild && (seg.re.test('.grok') || seg.re.test('installed-plugins') || seg.re.test('plugin-data')))) return true
    }
    return false
  }
  /** Whether a word, read as a path, could land in a protected place. */
  const reaches = (w, { ancestor = true } = {}) => {
    const alts = expansions(w.tokens)
    if (!alts) return true
    for (const tokens of alts) {
      for (const [cand, anc] of candidates(tokens, ancestor)) {
        const value = literal(cand)
        if (value === undefined) {
          if (patternReaches(cand, anc)) return true
          continue
        }
        if (!value) continue
        const abs = isAbsolute(value) ? value : here ? posix.join(hereText(), value) : undefined
        // a relative path from a folder the hook can't tell could be anywhere
        if (abs === undefined || literalReaches(abs, anc)) return true
      }
    }
    return false
  }

  /** An assignment's value as a path: one the hook can't read at all is judged where the variable is used. */
  const assigned = (tokens, opts) => tokens[0]?.t !== 'a' && reaches({ tokens }, opts)

  const normalized = []
  let obscured = false
  for (const { words, redirs, stdin } of commands) {
    for (const r of redirs) if (reaches(r, { ancestor: false })) return { deny: HOME_REASON(`a redirect to \`${text(r).slice(0, 80)}\``) }
    let i = 0
    // assignments before the command: their values are judged as paths (`GIT_DIR=~/.grok git …`); git's own variables
    // name folders it writes into, so one above the protected ones counts too (`GIT_WORK_TREE=~ git checkout .`)
    for (; i < words.length; i++) {
      const first = words[i].tokens[0]
      if (first?.t !== 'l' || !ASSIGN.test(first.v)) break
      if (assigned(valueOf(words[i]), { ancestor: GIT_VAR.test(first.v) })) return { deny: HOME_REASON(`\`${text(words[i]).slice(0, 80)}\``) }
    }
    // keywords and wrappers run the next word; `xargs` feeds it the rest of the line
    let fed = false
    // the string `xargs -I` replaces with each input
    let repl
    while (i < words.length) {
      const name = literal(words[i].tokens)
      const base = name?.split('/').pop().toLowerCase()
      if (KEYWORDS.has(name)) {
        i++
        continue
      }
      if (base === undefined || !Object.hasOwn(WRAPPERS, base)) break
      if (base === 'xargs') fed = true
      if (!words[i].plain) obscured = true
      const takes = WRAPPERS[base]
      i++
      while (i < words.length) {
        const w = literal(words[i].tokens)
        if (w === undefined) break
        // `env -S '<command line>'` splits a string into a command: a line the hook doesn't read
        if (base === 'env' && /^(?:-[a-zA-Z]*S|--split-string)/.test(w)) return { deny: NESTED(`env ${w}`) }
        if (base === 'xargs' && /^(?:-I|-i|--replace)/.test(w)) repl = w === '-I' ? literal(words[i + 1]?.tokens ?? []) : w.replace(/^-I|^-i|^--replace=?/, '') || '{}'
        if (takes.includes(w)) i += 2
        else if (w.startsWith('-') || (base === 'env' && ASSIGN.test(w)) || (base === 'timeout' && /^\d+(?:\.\d+)?[smhd]?$/.test(w))) i++
        else break
        if (base === 'env' && ASSIGN.test(w) && assigned(valueOf(words[i - 1]), { ancestor: GIT_VAR.test(w) })) return { deny: HOME_REASON(`\`${w.slice(0, 80)}\``) }
      }
    }
    if (i >= words.length) continue
    const nameWord = words[i]
    const name = literal(nameWord.tokens)
    // a command name the hook can't read could be any command
    if (name === undefined || (!PRINTS.has(name) && words.slice(i + 1, i + 3).some(w => w.tick))) return { deny: UNREADABLE(`\`${text(nameWord).slice(0, 80)}\``) }
    const base = name.split('/').pop().toLowerCase()
    const args = words.slice(i + 1)
    const lits = args.map(a => literal(a.tokens))
    // a name or subcommand spelled with quotes, escapes or variables: the core reads the line as the shell runs it too
    if (!nameWord.plain || args.slice(0, 2).some(a => !a.plain)) obscured = true
    normalized.push(words.map(text).join(' ') + redirs.map(r => ` > ${text(r)}`).join(''))
    if (base === 'grok') {
      const sub = grokSub(lits)
      if (sub) return { deny: GROK_REASON(sub), grok: sub }
    }
    if (base === 'cd' || base === 'pushd') {
      const target = args.find(a => !literal(a.tokens)?.startsWith('-'))
      // `cd -` goes back to a folder the hook can't tell
      if (lits.includes('-')) here = null
      else if (!target) here = segments(home)
      else if (reaches(target, { ancestor: false })) return { deny: HOME_REASON(`\`cd\` into \`${text(target).slice(0, 80)}\`, where any command could then write`) }
      else {
        const t = literal(target.tokens)
        here = t === undefined ? null : isAbsolute(t) ? segments(t) : here ? segments(posix.join(hereText(), t)) : null
      }
      continue
    }
    if (base === 'popd') {
      here = null
      continue
    }
    if (base === 'for' || DECLARES.has(base) || base === 'read') {
      for (const a of args) {
        const m = a.tokens[0]?.t === 'l' ? ASSIGN.exec(a.tokens[0].v) : null
        if (m && assigned(valueOf(a), { ancestor: false })) return { deny: HOME_REASON(`\`${text(a).slice(0, 80)}\``) }
      }
      continue
    }
    // a nested shell: its command is judged as a line of its own; one reading its commands from input can't be
    if (SHELLS.has(base) && !fed) {
      const c = lits.findIndex(a => /^-[a-z]*c[a-z]*$/i.test(a ?? ''))
      if (c >= 0) {
        const code = lits[c + 1]
        if (code === undefined) return { deny: NESTED(args[c + 1] ? text(args[c + 1]) : `${base} -c`) }
        const inner = judgeShell(code, guard, hereText(), { depth: depth + 1, env })
        if (inner.deny) return inner
        normalized.push(inner.normalized ?? code)
        obscured = true
        continue
      }
      const file = lits.find(a => a !== undefined && !a.startsWith('-'))
      if (lits.some(a => a === '-s') || file === undefined || /^\/(?:dev|proc)\//.test(file)) return { deny: NESTED(`${name} reading its commands from input`) }
    }
    if (base === 'eval') {
      if (lits.some(x => x === undefined)) return { deny: NESTED(args.map(text).join(' ').slice(0, 80)) }
      const inner = judgeShell(lits.join(' '), guard, hereText(), { depth: depth + 1, env })
      if (inner.deny) return inner
      normalized.push(inner.normalized ?? lits.join(' '))
      obscured = true
      continue
    }
    if (fed && SHELLS.has(base)) return { deny: NESTED(`${name} fed by xargs`) }
    // a command that only reads: whatever its words name
    // (`LESSOPEN`/`LESSCLOSE` anywhere in the line make a reader run a command on its files)
    if (READS.has(base) && !LESS_PIPE.test(command) && !(READ_WRITES[base] && lits.some(a => a === undefined || READ_WRITES[base].test(a)))) continue
    // the verify skill's own script: its path is the installed plugin's; the rest of its words are judged
    const own = ownScript(name, lits, guard, command)
    // `… | xargs cmd`: the paths come from the rest of the line, so every word of it is judged as one
    const judged = fed ? commands.flatMap(c => c.words).map(w => (repl ? { ...w, tokens: replaced(w.tokens, repl) } : w)) : own ? [...args.slice(1), ...own.implied] : args
    const into = INTO.has(base) && !fed ? intoFolder(args, lits) : -1
    // what a here-string or heredoc feeds `xargs` becomes its words: judged as paths
    if (fed) {
      for (const item of stdin ?? []) {
        const fedWords = item.word ? [item.word] : item.expands ? parseLine(item.text.replace(/\n/g, ' '), vars, subs).flatMap(c => c.words) : item.text.split(/\s+/).filter(Boolean).map(v => ({ tokens: [{ t: 'l', v }] }))
        for (const w of fedWords) if (reaches(w)) return { deny: HOME_REASON(`\`xargs\` fed \`${text(w).slice(0, 80)}\``) }
      }
    }
    for (let k = 0; k < judged.length; k++) {
      const a = judged[k]
      const value = literal(a.tokens)
      // options, and what `echo`, `printf` and `git … -m` print as text
      if (value?.startsWith('-') && !value.includes('=') && !value.includes('/')) continue
      if (PRINTS.has(base)) continue
      if (base === 'git' && !fed && MESSAGES.test(gitSub(lits) ?? '') && k > 0 && /^(?:-[aenqsv]*m|--message)$/.test(literal(judged[k - 1].tokens) ?? '')) continue
      if (base === 'git' && !fed && MESSAGES.test(gitSub(lits) ?? '') && /^(?:-[aenqsv]*m.|--message=)/.test(literal(a.tokens.slice(0, 1)) ?? '')) continue
      // a word naming a `.grok/` path inside it (`git update-index --cacheinfo 100644,<blob>,.grok/config.toml`): Grok's
      // config, in the home or the project, whatever the command does with it
      if (GROK_WORD.test(value ?? text(a))) return { deny: HOME_REASON(`\`${base}\` naming \`${text(a).slice(0, 80)}\``) }
      // a folder above the protected ones, as the target `cp`/`mv` put things into: what lands there is judged
      if (k === into) {
        if (reaches(a, { ancestor: false })) return { deny: HOME_REASON(`\`${text(a).slice(0, 80)}\``) }
        continue
      }
      if (reaches(a)) return { deny: HOME_REASON(`\`${base}\` naming \`${text(a).slice(0, 80)}\`, which could reach it once the shell expands it`) }
    }
    if (into >= 0) {
      const dest = args[into]
      // a folder's contents copied into it (`cp -r x/. ~`, `cp -T x ~`, `rsync -a x/ ~`): what lands there could be anything
      const contents = lits.some(a => /^-[a-zA-Z]*T$|^--no-target-directory$/.test(a ?? '')) || args.slice(0, into).some(src => /(?:^|\/)\.?\/*$/.test(literal(src.tokens) ?? '') && !literal(src.tokens)?.startsWith('-'))
      if (contents && reaches(dest)) return { deny: HOME_REASON(`\`${base}\` copying a folder's contents into \`${text(dest).slice(0, 80)}\``) }
      for (const src of args.slice(0, into)) {
        const v = literal(src.tokens)
        if (v?.startsWith('-')) continue
        const tokens = [...dest.tokens, { t: 'l', v: '/' }, ...lastSegment(src.tokens)]
        if (reaches({ tokens }, { ancestor: false })) return { deny: HOME_REASON(`\`${base}\` into \`${text(dest).slice(0, 80)}\``) }
      }
    }
  }
  // what `$(…)` and backquotes run is a line of its own
  for (const sub of subs) {
    const inner = judgeShell(sub, guard, hereText(), { depth: depth + 1, env })
    if (inner.deny) return inner
    if (inner.normalized) {
      normalized.push(inner.normalized)
      obscured = true
    }
  }
  return obscured ? { normalized: normalized.join(' ; ') } : {}
}

/** A word's tokens with each `xargs -I` replace string read as anything (the input it stands for). */
function replaced(tokens, repl) {
  if (!repl) return tokens
  return tokens.flatMap(t => (t.t === 'l' && t.v.includes(repl) ? t.v.split(repl).flatMap((part, k) => [...(k ? [{ t: 'a' }] : []), ...(part ? [{ t: 'l', v: part }] : [])]) : [t]))
}

/** A brace option's tokens: a value that holds braces of its own reads as anything (options are one level deep). */
const flat = tokens => (tokens.some(t => t.t === 'b') ? [{ t: 'a' }] : tokens)

/** An assignment word's value tokens (after its first `=`). */
function valueOf(w) {
  const [head, ...rest] = w.tokens
  const eq = head.v.indexOf('=')
  return [...(head.v.length > eq + 1 ? [{ t: 'l', v: head.v.slice(eq + 1) }] : []), ...rest]
}

/** The candidates a word stands for as a path: itself, the part after its `=`, its `:`-separated parts, an option's path. */
function candidates(tokens, ancestor) {
  const out = [[tokens, ancestor]]
  const k = tokens.findIndex(t => t.t === 'l' && t.v.includes('='))
  if (k >= 0) {
    const v = tokens[k].v
    out.push([[...(v.indexOf('=') + 1 < v.length ? [{ t: 'l', v: v.slice(v.indexOf('=') + 1) }] : []), ...tokens.slice(k + 1)], ancestor])
  }
  const whole = literal(tokens)
  if (whole !== undefined) {
    if (whole.includes(':')) for (const part of whole.split(':')) if (part) out.push([[{ t: 'l', v: part }], false])
    // `-o/path`, `-C/path`: an option glued to its path
    if (whole.startsWith('-') && whole.includes('/')) out.push([[{ t: 'l', v: whole.slice(whole.indexOf('/')) }], false])
  } else if (tokens[0]?.t === 'l' && tokens[0].v.startsWith('-') && tokens[0].v.includes('/')) {
    out.push([[{ t: 'l', v: tokens[0].v.slice(tokens[0].v.indexOf('/')) }, ...tokens.slice(1)], false])
  }
  return out
}

/** The index of the folder a `cp`/`mv`/`ln`/`install`/`rsync` puts its sources into (its last word), or -1. */
function intoFolder(args, lits) {
  if (lits.some(a => a === '-t' || a?.startsWith('--target-directory'))) return -1
  const operands = lits.map((a, k) => (a?.startsWith('-') ? -1 : k)).filter(k => k >= 0)
  return operands.length >= 2 ? operands[operands.length - 1] : -1
}

/** A word's last path segment, as tokens (a source's name inside the folder it is copied into). */
function lastSegment(tokens) {
  const v = literal(tokens)
  if (v !== undefined) return [{ t: 'l', v: posix.basename(v) }]
  const k = tokens.findLastIndex(t => t.t === 'l' && t.v.includes('/'))
  if (k < 0) return tokens
  return [{ t: 'l', v: tokens[k].v.slice(tokens[k].v.lastIndexOf('/') + 1) }, ...tokens.slice(k + 1)]
}

/** The installed verify skill's own scripts: capture.mjs (screenshots) and report.mjs (the evidence pages). */
const CAPTURE = '/skills/verify/scripts/capture.mjs'
const REPORT = '/skills/verify/scripts/report.mjs'

/**
 * The installed JBIT plugin running its own verify script as the skill does: `node <plugin root>/skills/verify/scripts/
 * {capture,report}.mjs <args>`, `node` being the one on the PATH the line doesn't change (or the Node running this
 * hook). The script's path is the plugin's (under `~/.grok/installed-plugins/`, which the guard protects); its other
 * words are judged like any other, with `report.mjs plan`'s default paths (`docs/PLAN.md`, `docs/evidence`) among them.
 * `{ implied }` (those defaults as words), or undefined.
 */
function ownScript(name, lits, guard, line) {
  if (!str(guard.pluginRoot) || !isAbsolute(guard.pluginRoot)) return undefined
  if (name !== 'node' && name !== process.execPath) return undefined
  if (name === 'node' && /(?:^|[^\w])PATH\+?=|\balias\b|\bhash\b/.test(line)) return undefined
  const root = trim(guard.pluginRoot)
  const realRoot = resolved(root, '/')
  const own = [CAPTURE, REPORT].find(s => lits[0] === root + s || lits[0] === realRoot + s)
  if (!own) return undefined
  const implied = own === REPORT && lits[1] === 'plan' ? ['docs/PLAN.md', 'docs/evidence'].slice(Math.max(0, lits.length - 2)) : []
  return { implied: implied.map(v => ({ tokens: [{ t: 'l', v }], plain: true })) }
}

const UNREADABLE = what =>
  `JBIT blocked this call: it can't read the command it would run (${what}): a command name spelled with a variable, a substitution, a glob or a brace, or a line that sets or uses \`IFS\`, can be any command, and the outward hold, the commit gate and the ~/.grok guard all read the command name. Spell the command out.`
const UNREAD_FULLY = what =>
  `JBIT blocked this call: the guard can't read this command fully (${what.join(', ')}) and it may reach Grok's own config, sign-in, plugins or JBIT's hook state under \`~/.grok\`. Write it without those constructs (plain words, \`$VAR\`, \`\${VAR:-default}\`, literal paths), or ask the user to run it.`
const NESTED = what =>
  `JBIT blocked this call: it runs a nested shell or \`eval\` whose command the hook can't read (\`${String(what).slice(0, 80)}\`), so it can't check what that runs. Run the command directly.`
const GROK_REASON = sub => `JBIT blocked this call: \`grok ${sub}\` rewrites Grok's own config, plugins or sign-in under \`~/.grok/\`, and a change there can silently turn JBIT's hooks off. Ask the user to run it themselves.`

/** Whether a shell command line is denied by the guard (any reason): for tests and callers that only need a yes. */
export const writesProtected = (command, guard = guardOf(), { cwd, project } = {}) => !!judgeShell(command, guard, cwd ?? project).deny

/** A backslash or a drive letter: a Windows path, which this POSIX resolver would read as one odd file name. */
const WINDOWS = /\\|^[A-Za-z]:/

/** A path a file tool names, with a leading `~/` (or `$HOME/`) read as the home, as Grok's file tools read it. */
const homeExpanded = (p, home) => p.replace(/^(?:~|\$HOME|\$\{HOME\})(?=\/|$)/, trim(home))

/**
 * A shell command as the core judges it: denied when the guard refuses it, else the line itself and, when it hides its
 * command behind quotes, escapes, variables or a nested shell, the line as the shell would run it, so the commit gate,
 * the secret guard and the outward hold read `git commit` and `git push` however they are spelled.
 */
function shell(command, root, guard, cwd) {
  const r = judgeShell(command, guard, cwd ?? root)
  if (r.deny) return deny(r.deny)
  return str(r.normalized) && r.normalized !== command ? calls({ tool: 'Bash', command }, { tool: 'Bash', command: r.normalized }) : calls({ tool: 'Bash', command })
}

/** Whether a resolved path is, or lies in, a folder the guard keeps every write out of (a Grok home, the plugin's folders). */
function inRoots(path, guard) {
  const p = segments(path.toLowerCase())
  return rootsOf(guard).some(r => p.length >= r.length && r.every((x, k) => x === p[k]))
}

/**
 * Whether a string from an unknown tool's input names a protected path: each of its words (and the part after a `=` or
 * between `:`), with a leading `~`, `$HOME`, `$GROK_HOME`, `$GROK_PLUGIN_DATA` or `$GROK_PLUGIN_ROOT` read as the
 * folder it names, resolved against the project through symlinks.
 */
function namesProtected(s, guard, root) {
  const dirs = { HOME: trim(guard.home), GROK_HOME: guard.grokHome ?? `${trim(guard.home)}/.grok`, GROK_PLUGIN_DATA: guard.pluginData, GROK_PLUGIN_ROOT: guard.pluginRoot }
  const expand = p => p.replace(/^~(?=\/|$)/, trim(guard.home)).replace(/^\$\{?(HOME|GROK_HOME|GROK_PLUGIN_DATA|GROK_PLUGIN_ROOT)\}?(?=\/|$)/, (m, n) => dirs[n] ?? m)
  const words = [s, ...s.split(/[\s'"`;&|<>()]+/)].filter(Boolean)
  for (const w of words) {
    for (const p of [w, w.slice(w.indexOf('=') + 1), ...w.split(':')]) {
      if (!p || WINDOWS.test(p)) continue
      const at = resolved(expand(p), root)
      if (at && (protectedPath(at, guard) || inRoots(at, guard) || /\/\.grok\/*$/i.test(at))) return true
    }
  }
  return false
}

/**
 * `{ kind: 'calls', calls, unknown? }` for the core to judge, `{ kind: 'allow' }`, or `{ kind: 'deny', reason }`.
 * `root` is the project's directory; `guard` what keeps writes out of Grok's config (guardOf()); `resolvedPath` the
 * payload's own absolute path for a file tool, checked against the guard too.
 */
export function mapTool(tool, input, root, guard = guardOf(), { resolvedPath } = {}) {
  if (READ_ONLY.has(tool)) return { kind: 'allow' }
  const at = p => {
    if (WINDOWS.test(p)) return { error: deny(`JBIT blocked this \`${tool}\` call: \`${p.slice(0, 80)}\` is a Windows-style path (a backslash or a drive letter), which the hook can't resolve against the project to check the plan's gates. Use a forward-slash path.`) }
    const path = resolved(homeExpanded(p, guard.home), root)
    if (!path) return { error: unreadable(tool, `a path it can't resolve: \`${p.slice(0, 80)}\``) }
    if (protectedPath(path, guard)) return { error: deny(HOME_REASON(`\`${path}\``)) }
    // the path Grok itself resolved is checked too
    if (str(resolvedPath) && isAbsolute(resolvedPath) && protectedPath(resolved(resolvedPath, '/') ?? resolvedPath, guard)) return { error: deny(HOME_REASON(`\`${resolvedPath}\``)) }
    return { path }
  }
  if (TOOLS.shell.includes(tool)) {
    if (!isObj(input) || !str(input.command)) return unreadable(tool, 'no `command` string')
    let cwd = root
    const dirKey = ['working_directory', 'cwd', 'workdir'].find(k => input[k] !== undefined && input[k] !== null && input[k] !== '')
    if (dirKey) {
      const raw = str(input[dirKey]) && !WINDOWS.test(input[dirKey]) ? homeExpanded(input[dirKey], guard.home) : undefined
      cwd = raw === undefined ? undefined : resolved(raw, resolved(root, '/') ?? root)
      if (!str(cwd)) return unreadable(tool, `no usable \`${dirKey}\``)
      // a command run inside the config runs there whatever its words name, as `cd <folder> && …` does
      if (protectedPath(cwd, guard) || inRoots(cwd, guard) || /(?:^|\/)\.grok(?:\/|$)/i.test(cwd)) return deny(HOME_REASON(`a command run in \`${cwd}\``))
    }
    return shell(input.command, root, guard, cwd)
  }
  if (TOOLS.write.includes(tool) || TOOLS.edit.includes(tool) || TOOLS.hashline.includes(tool)) {
    const p = isObj(input) ? first(input, ['file_path', 'path', 'target_file', 'filePath']) : undefined
    if (!str(p)) return unreadable(tool, 'no `file_path` string')
    const r = at(p)
    if (r.error) return r.error
    if (TOOLS.write.includes(tool)) {
      const content = first(input, ['content', 'contents'])
      if (typeof content !== 'string') return unreadable(tool, 'no `content` string')
      return calls({ tool: 'Write', file_path: r.path, content })
    }
    if (TOOLS.hashline.includes(tool)) {
      const { file_path, path, target_file, filePath, ...rest } = input
      return calls({ tool: 'Edit', file_path: r.path, old_string: '', new_string: JSON.stringify(rest) })
    }
    if (typeof input.old_string !== 'string' || typeof input.new_string !== 'string') return unreadable(tool, 'no `old_string` and `new_string` strings')
    const edit = { tool: 'Edit', file_path: r.path, old_string: input.old_string, new_string: input.new_string }
    if (input.replace_all === true) edit.replace_all = true
    return calls(edit)
  }
  if (TOOLS.patch.includes(tool)) {
    const text = typeof input === 'string' ? input : isObj(input) ? first(input, ['patch', 'input', 'content']) : undefined
    const patch = parsePatch(text)
    if (!patch.ok) return deny(`JBIT blocked this \`${tool}\` call: it couldn't read the patch (${patch.reason}), and a patch it can't check doesn't run. Use \`write\` or \`search_replace\` instead.`)
    const out = []
    for (const f of patch.files) {
      for (const p of [f.path, f.moveTo].filter(str)) {
        const r = at(p)
        if (r.error) return r.error
        if (f.op === 'add' && p === f.path) out.push({ tool: 'Write', file_path: r.path, content: f.content ?? '' })
        else out.push({ tool: 'Edit', file_path: r.path, old_string: '', new_string: '' })
      }
    }
    return calls(...out)
  }
  if (TOOLS.agent.includes(tool)) {
    if (!isObj(input)) return unreadable(tool, 'the input is not an object')
    const agent = { tool: 'Agent', description: first(input, ['description']) ?? '', prompt: first(input, ['prompt']) ?? '' }
    const type = first(input, ['subagent_type', 'subagentType', 'agent_type'])
    if (str(type)) agent.subagent_type = type
    if (input.background === true) agent.run_in_background = true
    return calls(agent)
  }
  // a tool JBIT doesn't know: refused when its input names a protected path, else judged as an edit of a file that
  // stands for it, so a held stage refuses it as it refuses `write` (the hook can't tell whether it writes)
  if (typeof input === 'string' && input) return deny(unknownReason(tool, 'its input is raw text'))
  const found = strings(input)
  // an input too deep or too long to read whole may hide a path anywhere in it
  if (found.cut) return deny(unknownReason(tool, 'its input is nested too deep or holds too many strings to read whole'))
  for (const s of found) if (namesProtected(s, guard, resolved(root, '/') ?? root)) return deny(HOME_REASON(`\`${tool}\` naming \`${s.slice(0, 80)}\``))
  const safe = String(tool).replace(/[^A-Za-z0-9_.-]/g, '_').slice(0, 80) || 'tool'
  const held = { tool: 'Edit', file_path: join(resolved(root, '/') ?? root, UNKNOWN_DIR, safe), old_string: '', new_string: '' }
  // a command it carries is judged as a shell command too: the guard, the outward hold, the commit and secret gates
  const commands = isObj(input) ? COMMAND_KEYS.map(k => input[k]).filter(str) : []
  // an `argv` array is a command too, its words as given
  if (isObj(input) && Array.isArray(input.argv) && input.argv.length && input.argv.every(a => typeof a === 'string')) commands.push(input.argv.map(shq).join(' '))
  const bash = []
  for (const command of commands) {
    const r = shell(command, root, guard, root)
    if (r.kind === 'deny') return r
    bash.push(...r.calls)
  }
  return { kind: 'calls', calls: [held, ...bash], unknown: tool }
}

/** Input keys of a tool JBIT doesn't know that carry a shell command. */
const COMMAND_KEYS = ['command', 'cmd', 'script', 'shell_command', 'commandLine', 'command_line']

const unknownReason = (tool, what) =>
  `JBIT blocked \`${tool}\`: it doesn't know this tool, and ${what}, which the plan's gates can't check. Use run_terminal_command, write or search_replace instead, or ask the user.`
