#!/usr/bin/env node
// JBIT's Grok Build (`grok`) command hook: the entry script, run as `node <this> <Event>` with the event's JSON on
// stdin. It imports nothing of the adapter statically: it reads the event, then loads the handler (`handler.mjs`, which
// loads map.mjs and the core) inside a try/catch, so a module that fails to load fails closed like any other crash.
// The package's hooks.json sets `failClosed` on PreToolUse, so Grok denies a call whose hook printed nothing or crashed;
// this hook still prints an explicit decision on every path of a guarded call: {"decision":"allow"} on a pass,
// {"decision":"deny","reason"} on a refusal, a crash, bad stdin, an unknown event or a Node too old to load the core.
// A call counts as guarded when argv or the payload's `hook_event_name` (or its snake_case `hookEventName`) says
// PreToolUse, or the event is unknown. A watchdog answers before Grok's own timeout (HOOK_TIMEOUT_SEC in handler.mjs,
// 30 s in hooks.json) decides. Every answer is one JSON line on stdout, and the hook always exits 0: Grok reads exit 2
// as a deny and any other failure as allow (or, under failClosed, deny) with no reason the model can act on.

import { realpathSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const CRASH = "JBIT's hook failed on this call, so the call doesn't run (its guard fails closed). Retry it; if it keeps failing, tell the user."
const KNOWN = new Set(['PreToolUse', 'PostToolUse', 'UserPromptSubmit', 'Stop', 'SubagentStart', 'SessionStart', 'SessionEnd', 'SubagentStop'])
/** The watchdog: under the 30 s `timeout` the package's hooks.json sets (handler.mjs HOOK_TIMEOUT_SEC). */
const WATCHDOG_DEFAULT_MS = 25000
/** `JBIT_HOOK_WATCHDOG_MS` when it is a whole number of milliseconds above 0 and under the default, else the default. */
export function watchdogMs(env = process.env) {
  const n = Number(env.JBIT_HOOK_WATCHDOG_MS)
  return Number.isInteger(n) && n > 0 && n < WATCHDOG_DEFAULT_MS ? n : WATCHDOG_DEFAULT_MS
}

const deny = reason => ({ decision: 'deny', reason })

function payloadOf(raw) {
  try {
    const v = JSON.parse(raw)
    return v !== null && typeof v === 'object' && !Array.isArray(v) ? v : undefined
  } catch {
    return undefined
  }
}

/** The payload names a PreToolUse: Grok sends `hook_event_name: "PreToolUse"` and `hookEventName: "pre_tool_use"`. */
const namesPre = payload => payload?.hook_event_name === 'PreToolUse' || payload?.hookEventName === 'pre_tool_use' || payload?.hookEventName === 'PreToolUse'

/** Whether this call gates a tool: an explicit decision is owed. */
const guarded = (event, payload) => event === 'PreToolUse' || namesPre(payload) || !KNOWN.has(event)

/** A Node that can't load the core: a guarded call is refused and the model is told why after its next tool call. */
function nodeTooOld(event, payload, message) {
  if (guarded(event, payload)) return deny(message)
  if (event === 'PostToolUse') return { hookSpecificOutput: { hookEventName: 'PostToolUse', additionalContext: message } }
  return {}
}

/** The line to print: a guarded call gets an allow or a deny with a reason, whatever `out` holds. */
function line(out, gate) {
  if (gate) {
    if (out?.decision === 'allow') return '{"decision":"allow"}\n'
    const reason = out?.decision === 'deny' && typeof out.reason === 'string' && out.reason ? out.reason : CRASH
    return `${JSON.stringify(deny(reason))}\n`
  }
  // an event that gates no tool never gets a deny (JBIT never refuses a prompt): a failure there says nothing
  if (out?.decision === 'deny') return '{}\n'
  try {
    return `${JSON.stringify(out && typeof out === 'object' ? out : {})}\n`
  } catch {
    return '{}\n'
  }
}

/**
 * `print`, run for the first answer only: the watchdog or an error handler can fire while the first answer is still
 * being written (the process exits only once it is), and Grok reads one line.
 */
export function answerOnce(print) {
  let done = false
  return out => {
    if (done) return
    done = true
    print(out)
  }
}

async function readStdin() {
  const chunks = []
  for await (const chunk of process.stdin) chunks.push(chunk)
  return Buffer.concat(chunks).toString('utf8')
}

async function main() {
  const event = process.argv[2]
  let payload
  const finish = answerOnce(out => process.stdout.write(line(out, guarded(event, payload)), () => process.exit(0)))
  // a failure: line() turns it into nothing on an event that gates no tool
  const failed = reason => finish(deny(reason ?? CRASH))
  // a hook that hangs answers before Grok's own timeout decides for it
  setTimeout(() => failed(), watchdogMs())
  process.on('uncaughtException', () => failed())
  process.on('unhandledRejection', () => failed())
  try {
    const raw = await readStdin()
    payload = payloadOf(raw)
    if (!KNOWN.has(event)) return failed(`JBIT blocked this call: its hook was run for an event it doesn't know (\`${String(event).slice(0, 40)}\`), so it fails closed. Tell the user JBIT's hooks.json is out of date; reinstall the plugin.`)
    if (!payload && guarded(event, payload)) return failed(`JBIT blocked this call: the hook couldn't read the event's input (not a JSON object), and a call it can't check doesn't run. Retry it; if it keeps failing, tell the user.`)
    const { handle } = await import('./handler.mjs')
    // the payload's own event name wins over argv when they disagree on a guarded call
    finish(await handle(namesPre(payload) ? 'PreToolUse' : event, raw))
  } catch (err) {
    process.stderr.write(`jbit hook: ${event}: ${String(err?.message ?? err).split('\n')[0].slice(0, 200)}\n`)
    finish(err?.code === 'JBIT_NODE' ? nodeTooOld(event, payload, err.message) : guarded(event, payload) ? deny(CRASH) : {})
  }
}

/** Whether this file is the script node runs (not a module a test imports). */
function isEntry() {
  if (!process.argv[1]) return false
  try {
    return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))
  } catch {
    // can't tell: run, as the hook must answer
    return true
  }
}

if (isEntry()) main()
