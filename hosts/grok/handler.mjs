// JBIT's Grok Build (`grok`) hook handler, loaded by the entry script (`hook.mjs`) inside its try/catch, so a module
// that fails to load (a syntax error here, in map.mjs or in the core) still fails closed. It runs the Claude hook's
// handlers through the host-neutral core (`hosts/core/`) and answers in Grok's words (stage-1 spike,
// docs/research/grok-spike-2026-12.md):
// - PreToolUse       → {"decision":"allow"} or {"decision":"deny","reason"}, always explicit: the package's hooks.json
//                      sets `failClosed`, under which Grok denies a call whose hook printed nothing
// - UserPromptSubmit → {}: Grok drops its output. The prompt still runs through the core (arming, approval), and what
//                      it would have added waits for the prompt's first PostToolUse. It resets the Stop count and the
//                      once-per-prompt `## Now` mark. A subagent's prompt (the parent's brief) is never a user prompt.
// - PostToolUse      → {"hookSpecificOutput":{"hookEventName":"PostToolUse","additionalContext"}}: the plan's `## Now`
//                      once per prompt and again when it changes, plus notices earlier calls raised; the one context
//                      that reaches the model on Grok
// - Stop             → {"decision":"block","reason"} while autopilot carries on, on `reason: end_turn` only; Grok
//                      honours 8 per turn, so this hook counts its own (STOP_CAP), reset on a new prompt
// - SubagentStart    → {}: links the child's session id (`agent_id`) to the parent's session (`session_id`), so the
//                      child's tool calls, which carry no `agent_id`, are judged in the parent's session (sessionFor)
// - SessionStart, SubagentStop, SessionEnd → {} (not registered: nothing JBIT says there reaches the model)
// A crash, no project or no data folder denies a PreToolUse; elsewhere it adds nothing.
import { createHash, randomUUID } from 'node:crypto'
import { closeSync, mkdirSync, openSync, readdirSync, readFileSync, realpathSync, statSync, unlinkSync } from 'node:fs'
import { isAbsolute, join, relative } from 'node:path'
import { guardOf, mapTool, userPrompt } from './map.mjs'

const CRASH = "JBIT's hook failed on this call, so the call doesn't run (its guard fails closed). Retry it; if it keeps failing, tell the user."
const NO_TOOL = "JBIT blocked this call: the hook couldn't read which tool it is (no `tool_name` on the event), and a call it can't check doesn't run. Retry it; if it keeps failing, tell the user."
const NO_PROJECT = tool => `JBIT blocked \`${tool}\`: the hook couldn't tell which project this is (no usable \`cwd\` on the event), so it can't check the plan's gates and fails closed.`
const NO_DATA = tool => `JBIT blocked \`${tool}\`: the hook has no data folder (Grok sets GROK_PLUGIN_DATA for a plugin's hooks), so it can't keep the session's state and fails closed. Tell the user JBIT's hooks need to run from the installed plugin.`
const TRUNCATED = tool => `JBIT blocked \`${tool}\`: Grok cut this call's input short before handing it to the hook (\`toolInputTruncated\`), so the hook can't see all of what it would do, and a call it can't check doesn't run. Split the call into smaller ones.`
const BROKEN_STATE = files =>
  `JBIT blocked this call: its saved session state is corrupt (${files.map(f => `\`${f}\``).join(', ')} in JBIT's plugin data folder, \`$GROK_PLUGIN_DATA\`, under \`~/.grok/plugin-data/\`), so it can't check the plan's gates and fails closed. Tell the user to delete ${files.length > 1 ? 'those files' : 'that file'} themselves (the hook refuses to let a tool write there); JBIT starts that session's state afresh.`
const UNKNOWN_NOTE = tool => `(\`${tool}\` is a tool JBIT doesn't know to be read-only, so it is held like an edit.)`
/** Stop blocks per user prompt before the hook lets the turn end: Grok's own per-turn cap (stage-1 spike, r06 and r07). */
export const STOP_CAP = 8
/** The `timeout` (seconds) the package's hooks.json gives every hook; hook.mjs answers by its own watchdog first. */
export const HOOK_TIMEOUT_SEC = 30
/** The most `additionalContext` Grok passes on: it clips the rest. */
export const CONTEXT_LIMIT = 10000

export const allow = () => ({ decision: 'allow' })
export const deny = reason => ({ decision: 'deny', reason: typeof reason === 'string' && reason ? reason : CRASH })
const context = text => ({ hookSpecificOutput: { hookEventName: 'PostToolUse', additionalContext: text } })

const str = x => typeof x === 'string' && x.length > 0

/** The project: the event's `cwd`, absolute and a directory. Its real path, or undefined. */
export function projectDir(input) {
  const dir = str(input?.cwd) ? input.cwd : input?.workspaceRoot
  if (!str(dir) || !isAbsolute(dir)) return undefined
  try {
    const real = realpathSync(dir)
    return statSync(real).isDirectory() ? real : undefined
  } catch {
    return undefined
  }
}

const dataDir = (env = process.env) => env.GROK_PLUGIN_DATA || env.CLAUDE_PLUGIN_DATA || undefined

/** The session: Grok's `session_id`. A subagent runs as a session of its own (the child's id). */
const sessionOf = input => (str(input.session_id) ? input.session_id : str(input.sessionId) ? input.sessionId : 'unknown')

/**
 * The event comes from inside a subagent: its payloads carry `agent_type` / `subagentType`, and its transcript sits
 * under the parent's `subagents/` folder. Not for SubagentStart, whose `agent_type` names the child it starts.
 */
export const inSubagent = input =>
  str(input.agent_type) ||
  str(input.subagentType) ||
  [input.transcript_path, input.transcriptPath].some(p => str(p) && /\/agent-transcripts\/[^/]+\/subagents\//.test(p))

async function core(input, project, sessionId = sessionOf(input), dir = dataDir()) {
  const { createCore } = await import('../core/index.mjs')
  return createCore({ projectDir: project, dataDir: dir, sessionId })
}

/**
 * Where the strict judge of an unlinked child keeps its state: a folder of its own beside the sessions', so no real
 * session's id can name it (a main session called `strict-<child>` included) and nothing it sets reaches the child's own
 * session (whose Stop would then carry autopilot on inside the subagent).
 */
const strictDir = () => join(dataDir(), 'strict')

/** How many parents up a nested subagent's chain is followed. */
const MAX_DEPTH = 4

/** A session the hook knows as a main one: it saw an event from it with no subagent marks. */
async function isMain(c) {
  return (await c.host.get('main')) === true
}

/**
 * The main session a subagent's calls are judged in: its parent, as SubagentStart recorded it, followed up a nested
 * chain to a session the hook knows as a main one. Undefined when none is found.
 */
async function parentOf(input, mine, project) {
  const seen = new Set([sessionOf(input)])
  let p = await mine.host.get('parent')
  for (let depth = 0; str(p) && depth < MAX_DEPTH && !seen.has(p); depth++) {
    seen.add(p)
    const c = await core(input, project, p)
    if (await isMain(c)) return { id: p, core: c }
    p = await c.host.get('parent')
  }
  return undefined
}

const STRICT =
  "(JBIT couldn't link this subagent to the session that started it, so it judges the subagent's calls by autopilot's strictest rules: armed, attended, no stage approved.)"

/**
 * Whose session judges a PreToolUse. A main session's calls are its own. A subagent's are its parent's, judged as
 * Claude Code judges a subagent's call (`agentId`: it reads the parent's session and moves none of it). With no parent
 * found it fails closed: a session armed attended with no stage approved, so an outward command and a held stage's
 * edits and spawns are refused whenever the plan's Mode line puts them under autopilot, the strictest any real session
 * could be.
 */
async function sessionFor(input, project) {
  const mine = await core(input, project)
  if (await isMain(mine)) return { mine, judge: mine }
  if (!(await seenAsSubagent(mine, input)) && !(await mine.host.get('parent'))) {
    await mine.host.set('main', true)
    return { mine, judge: mine }
  }
  const agentId = sessionOf(input)
  const parent = await parentOf(input, mine, project)
  if (parent) return { mine, judge: parent.core, agentId }
  const judge = await core(input, project, agentId, strictDir())
  const $ = judge.engine.$
  await $.state.set({ plugin: 'jbit', key: 'armed' }, true)
  await $.state.set({ plugin: 'jbit', key: 'unattended' }, 'off')
  await $.state.set({ plugin: 'jbit', key: 'cleared' }, [])
  return { mine, judge, agentId, strict: true }
}

/**
 * Whether a session not known as a main one is a subagent's: this event carries the subagent marks (recorded, so the
 * session stays a subagent's whatever its later events carry), or an earlier one did.
 */
async function seenAsSubagent(c, input) {
  // a main session stays one: marks on its later events (a tool Grok runs for it) neither unmake it nor stick
  if (await isMain(c)) return false
  if (inSubagent(input)) {
    if (!(await c.host.get('subagent'))) await c.host.set('subagent', true)
    return true
  }
  return (await c.host.get('subagent')) === true
}

/** Notices an earlier call raised that no answer could carry yet. */
async function takeNotices(c) {
  const pending = (await c.host.get('notices')) ?? []
  if (pending.length) await c.host.set('notices', undefined)
  return Array.isArray(pending) ? pending.filter(n => typeof n === 'string') : []
}

async function keepNotices(c, notices) {
  if (!notices.length) return
  const pending = (await c.host.get('notices')) ?? []
  await c.host.set('notices', [...(Array.isArray(pending) ? pending : []), ...notices].slice(-20))
}

async function PreToolUse(input, project) {
  const tool = str(input.tool_name) ? input.tool_name : input.toolName
  if (!str(tool)) return deny(NO_TOOL)
  const r = mapTool(tool, input.tool_input ?? input.toolInput, project ?? '/', guardOf(), { resolvedPath: input.resolvedPath })
  if (r.kind === 'allow') return allow()
  // an input Grok cut short may hide what the call does
  if ([input.toolInputTruncated, input.tool_input_truncated].some(t => t === true || t === 'true')) return deny(TRUNCATED(tool))
  if (r.kind === 'deny') return deny(r.reason)
  if (!project) return deny(NO_PROJECT(tool))
  if (!dataDir()) return deny(NO_DATA(tool))
  try {
    return await judgeCalls(input, project, r)
  } catch (err) {
    const broken = brokenStateFiles()
    if (broken.length) return deny(BROKEN_STATE(broken))
    throw err
  }
}

/**
 * The state files in the plugin's data folder that don't parse, relative to it: a corrupt one makes every call crash,
 * so the deny names it for the user to delete.
 */
export function brokenStateFiles(dir = dataDir()) {
  if (!str(dir)) return []
  const files = ['store.json']
  try {
    files.push(...readdirSync(join(dir, 'sessions')).filter(f => f.endsWith('.json')).slice(0, 500).map(f => join('sessions', f)))
  } catch {}
  return files.filter(f => {
    let text
    try {
      text = readFileSync(join(dir, f), 'utf8')
    } catch {
      return false
    }
    try {
      JSON.parse(text)
      return false
    } catch {
      return true
    }
  })
}

async function judgeCalls(input, project, r) {
  const { mine, judge, agentId, strict } = await sessionFor(input, project)
  const extra = []
  for (const one of r.calls) {
    const res = await judge.run({ kind: 'tool', call: one, ...(agentId ? { agentId } : {}) })
    if (res.decision === 'deny') {
      await keepNotices(mine, res.notices)
      if (!res.reason) return deny(CRASH)
      return deny([res.reason, r.unknown ? UNKNOWN_NOTE(r.unknown) : '', strict ? STRICT : ''].filter(Boolean).join('\n\n'))
    }
    extra.push(...res.context, ...res.notices)
  }
  // an allow's context rides on the call's PostToolUse
  await keepNotices(mine, extra.filter(t => typeof t === 'string' && t))
  return allow()
}

/** A `# JBIT` section of the plan, as the core marks one (dispatch.mjs: `# JBIT` and a line break). */
const SECTION = '# JBIT\n'
const isSection = t => typeof t === 'string' && t.startsWith(SECTION)
/** A prompt's own entry that carries the section and so supersedes the composed one (the armed entry). */
const supersedes = t => typeof t === 'string' && t.includes(SECTION) && !isSection(t)

const hash = text => createHash('sha256').update(String(text)).digest('hex').slice(0, 24)

/**
 * Claims a mark once, atomically: the first caller creates the marker file (O_EXCL) and gets true; every other, even one
 * running at the same moment, false. The marks live in the data folder under `now/`, one per session, prompt and
 * section. With no data folder nothing can be claimed.
 */
export function claimOnce(dir, ...parts) {
  if (!str(dir)) return false
  const folder = join(dir, 'now')
  mkdirSync(folder, { recursive: true, mode: 0o700 })
  try {
    closeSync(openSync(join(folder, parts.map(hash).join('.')), 'wx', 0o600))
    return true
  } catch (err) {
    if (err.code === 'EEXIST') return false
    throw err
  }
}

/** Drops a session's marks from earlier prompts. */
function dropMarks(dir, session, keep) {
  const prefix = `${hash(session)}.`
  try {
    for (const f of readdirSync(join(dir, 'now'))) if (f.startsWith(prefix) && !f.startsWith(`${prefix}${hash(keep)}.`)) unlinkSync(join(dir, 'now', f))
  } catch {}
}

/** The stages the user approved in this session, as the core keeps them. */
async function clearedOf(c) {
  const v = (await c.engine.$.state.get({ plugin: 'jbit', key: 'cleared' }))?.value
  return Array.isArray(v) ? v.filter(str) : []
}

/** Whether a notice says autopilot is holding this stage. */
const HOLD = /^(?:Autopilot \((?:attended|unattended)\) is holding before |JBIT autopilot is holding )/
const heldNotice = (text, stage) => str(text) && HOLD.test(text) && text.includes(stage)
const RELEASED = stage => `JBIT: ${stage} released by your approval; any earlier word that it waits for approval is out of date.`

/** The plan's section as the core composes it now: the text the once-per-prompt mark compares. */
async function composed(c) {
  const res = await c.run({ kind: 'compose' })
  return { section: res.context.filter(isSection).join('\n\n'), notices: res.notices }
}

async function UserPromptSubmit(input, project) {
  if (!project || !dataDir()) return {}
  const c = await core(input, project)
  // a subagent's prompt is its parent's brief: never the user's, so it neither arms nor approves anything; a session
  // that ever showed the subagent marks stays a subagent's
  if (await seenAsSubagent(c, input)) return {}
  await c.host.set('main', true)
  // a new prompt from the user: the continuation count and the `## Now` mark start again
  await c.host.set('stopBlocks', undefined)
  const text = userPrompt(input.prompt)
  const before = await clearedOf(c)
  const res = await c.run({ kind: 'prompt', text, origin: 'composer' })
  const pending = []
  if (res.decision === 'deny' && res.reason) pending.push(res.reason)
  let entries = res.context
  const notices = [...res.notices]
  // the core composes the plan's section before the prompt's handlers run (as Claude Code builds its request); composed
  // again now, it reads the prompt's approval, arming or level, so an approved stage isn't still called held. An armed
  // entry already superseded the stale section
  const fresh = await composed(c)
  // the section to deliver: an entry superseding it (the armed one) as it stands, else the plan's section composed now
  const section = res.decision !== 'deny' ? (entries.find(supersedes) ?? (entries.some(isSection) ? fresh.section : '')) : ''
  notices.push(...fresh.notices.filter(n => !notices.includes(n)))
  pending.push(...entries.filter(t => !isSection(t) && t !== section), ...(await takeNotices(c)), ...notices)
  // a stage this prompt released: a hold notice about it, queued by an earlier call (the turn end's "holding before",
  // a refusal's "is holding"), would reach the model after the release and read as still held. It is dropped, and the
  // release is said first
  const released = (await clearedOf(c)).filter(s => !before.includes(s))
  if (released.length) {
    const kept = pending.filter(t => !released.some(s => heldNotice(t, s)))
    pending.splice(0, pending.length, ...released.map(RELEASED), ...kept)
  }
  const gen = randomUUID()
  await c.host.set('prompt', { gen, rest: pending.filter(str), section, baseline: fresh.section })
  dropMarks(dataDir(), sessionOf(input), gen)
  return {}
}

/**
 * What the model is told after a tool call: in a main session, the prompt's own context on its first tool call, the
 * plan's `## Now` once per prompt and again whenever it changes, and the notices earlier calls raised; in a subagent,
 * the notices alone (its calls are judged in the parent's session, whose `## Now` it doesn't own).
 */
async function PostToolUse(input, project) {
  if (!project || !dataDir()) return {}
  const c = await core(input, project)
  const parts = []
  // only a session known as a main one (its prompt, or a PreToolUse, said so) gets the plan: a PostToolUse never makes one
  if (await isMain(c)) {
    const p = (await c.host.get('prompt')) ?? {}
    const gen = str(p.gen) ? p.gen : 'none'
    const session = sessionOf(input)
    const now = await composed(c)
    // each mark is claimed atomically, so hooks of calls running side by side deliver it once between them
    if (Array.isArray(p.rest) && p.rest.length && claimOnce(dataDir(), session, gen, 'rest')) parts.push(...p.rest)
    // the prompt's own section while the plan stands as it was then; the plan's section once it moves
    if (now.section && claimOnce(dataDir(), session, gen, now.section)) parts.push(str(p.section) && p.baseline === now.section ? p.section : now.section)
    parts.push(...now.notices)
    // once per session: the shell guard is best-effort when Grok's sandbox doesn't confine the session
    const notice = sandboxNotice()
    if (notice && claimOnce(dataDir(), 'sandbox', session)) parts.push(notice)
  }
  parts.push(...(await takeNotices(c)))
  const seen = new Set()
  const text = parts.filter(t => str(t) && !seen.has(t) && seen.add(t)).join('\n\n')
  return text ? context(text.length > CONTEXT_LIMIT ? `${text.slice(0, CONTEXT_LIMIT - 1)}…` : text) : {}
}

/** A child's start, in the parent's session: the child's own session id is linked to the parent's. */
async function SubagentStart(input, project) {
  if (!project || !dataDir()) return {}
  const parent = sessionOf(input)
  const child = str(input.agent_id) ? input.agent_id : input.subagentId
  if (!str(child) || child === parent || parent === 'unknown') return {}
  const c = await core(input, project, child)
  // the first link stands: a child's id names one child, started once
  // (a main session never consults a link: its calls are its own)
  if (!str(await c.host.get('parent'))) await c.host.set('parent', parent)
  return {}
}

async function Stop(input, project) {
  if (!project || !dataDir()) return {}
  // only a genuine turn end: Grok also fires Stop with `shutdown` at session end
  const reason = input.reason ?? input.stop_reason
  if (reason !== undefined && reason !== 'end_turn') return {}
  // a subagent's own core is never armed (its prompts arm nothing), so its Stop never blocks
  const c = await core(input, project)
  const p = (await c.host.get('prompt')) ?? {}
  return stopWith(Object.assign(c, { session: sessionOf(input), gen: str(p.gen) ? p.gen : 'none' }))
}

/** The Stop answer from a core: a block carrying `## Now`, counted only once it is the answer. */
export async function stopWith(c) {
  const res = await c.run({ kind: 'stop', reason: 'answer' })
  const notices = Array.isArray(res.notices) ? res.notices : []
  if (res.decision !== 'block') {
    await keepNotices(c, notices)
    return {}
  }
  const blocks = Number(await c.host.get('stopBlocks')) || 0
  if (blocks >= STOP_CAP) {
    await keepNotices(c, [...notices, `JBIT autopilot stopped carrying on by itself after ${STOP_CAP} continuations in one turn (Grok's own cap); a new prompt resumes it.`])
    return {}
  }
  const reason = typeof res.reason === 'string' ? res.reason : ''
  // the continuation is autopilot's own prompt: it goes through the prompt handlers as the plugin's, and what they add
  // (the plan's `## Now` first) rides in the reason, which Grok hands the model as a user message
  const next = await c.run({ kind: 'prompt', text: reason, origin: 'plugin' })
  const taken = await takeNotices(c)
  const extra = [...(next.context ?? []), ...taken, ...notices, ...(next.notices ?? [])].filter(t => typeof t === 'string' && t && !reason.includes(t))
  const text = [reason, ...extra].filter(Boolean).join('\n\n')
  if (!text) {
    await keepNotices(c, taken)
    return {}
  }
  await c.host.set('stopBlocks', blocks + 1)
  // the reason carried `## Now`: the next tool call's context needn't repeat it unless it changes
  const now = await composed(c).catch(() => undefined)
  if (now?.section && c.session) claimOnce(dataDir(), c.session, c.gen, now.section)
  return { decision: 'block', reason: text.length > CONTEXT_LIMIT ? `${text.slice(0, CONTEXT_LIMIT - 1)}…` : text }
}

const EVENTS = { PreToolUse, PostToolUse, UserPromptSubmit, Stop, SubagentStart }

/** The events the package's hooks.json registers. */
export const HOOK_EVENTS = Object.keys(EVENTS)
/** Grok events the hook may be run for and has nothing to say on. */
export const QUIET_EVENTS = ['SessionStart', 'SessionEnd', 'SubagentStop']

/**
 * Grok's built-in profiles that confine a session's shell (the `workspace` profile and the stricter ones): on Linux the
 * kernel refuses its writes to `~/.grok` (docs/research/grok-sandbox-2026-12.md). Grok sets
 * `GROK_SANDBOX_HOST_SERVER_PROFILE` in a hook's environment to the profile applied; the agent can't set it.
 */
export const CONFINING = new Set(['workspace', 'read-only', 'strict', 'minimal'])

/**
 * The notice for a session Grok's sandbox doesn't confine, or '' when it does: no profile, `off`, a custom profile the
 * hook can't check, or a platform where the profile leaves `~/.grok` partly open (macOS) or isn't enforced (Windows).
 */
export function sandboxNotice(env = process.env, platform = process.platform) {
  const profile = env.GROK_SANDBOX_HOST_SERVER_PROFILE
  if (platform === 'linux' && CONFINING.has(profile)) return ''
  const why = !str(profile) || profile === 'off'
    ? "Grok's sandbox is off in this session"
    : CONFINING.has(profile)
      ? `Grok's \`${profile}\` sandbox doesn't fully close \`~/.grok\` on this platform (${platform})`
      : `Grok's sandbox profile here (\`${profile.slice(0, 40)}\`) isn't one JBIT can check`
  return `JBIT: ${why}, so JBIT's guard on shell commands writing to Grok's config, sign-in, plugins and JBIT's own state under \`~/.grok\` is best-effort. Tell the user once, in a line: to make it a real barrier on Linux, add \`[sandbox]\` with \`profile = "workspace"\` to \`~/.grok/requirements.toml\` (so neither \`--sandbox off\` nor \`GROK_SANDBOX\` can turn it off) and restart Grok.`
}

/** The answer for one event, as the object to print; throws on anything it can't handle. */
export async function handle(event, raw) {
  const fn = EVENTS[event]
  if (!fn && QUIET_EVENTS.includes(event)) return {}
  if (!fn) throw new Error(`unknown event: ${String(event).slice(0, 40)}`)
  const input = JSON.parse(raw)
  if (input === null || typeof input !== 'object' || Array.isArray(input)) throw new Error('event is not an object')
  const project = projectDir(input)
  // subagent marks on any event a session sends (a read, a PostToolUse, a Stop…) make it a subagent's for good,
  // recorded before the event is judged. Not SubagentStart: it comes from the parent, its marks naming the child
  if (event !== 'SubagentStart' && project && dataDir() && inSubagent(input)) await seenAsSubagent(await core(input, project), input)
  return fn(input, project)
}
