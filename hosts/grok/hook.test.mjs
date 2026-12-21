// Tests for the Grok Build (`grok`) command hook, driven by the stage-1 spike's real payloads (hosts/grok/spike/*.json,
// each `{_spike, payload}`): tool names pinned to the fixtures, the mapping, the ~/.grok guard, and the hook run as Grok
// runs it (`node hook.mjs <Event>`, the fixture's payload on stdin with `$SCRATCH/proj` pointed at a temp git repo holding
// a docs/PLAN.md and `$HOME` at a throwaway home).
// Run: node --test hosts/grok/hook.test.mjs
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn, spawnSync, execFileSync } from 'node:child_process'
import { mkdtempSync, writeFileSync, mkdirSync, realpathSync, rmSync, readFileSync, readdirSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { TOOLS, READ_ONLY, UNKNOWN_DIR, guardOf, mapTool, userPrompt, writesProtected, protectedPath, grokConfigCommand, judgeShell } from './map.mjs'
import { STOP_CAP, HOOK_TIMEOUT_SEC, HOOK_EVENTS, QUIET_EVENTS, stopWith, claimOnce, inSubagent, sandboxNotice } from './handler.mjs'
import { planOn2, reportWith, FAKE_KEYS } from '../parity/scenarios.mjs'
import { NODE_TOO_OLD } from '../core/dispatch.mjs'
import { watchdogMs, answerOnce } from './hook.mjs'
import { heredocDelim } from './shellwords.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const HOOK = join(HERE, 'hook.mjs')
const SPIKE = join(HERE, 'spike')
const CAP = JSON.parse(readFileSync(join(HERE, 'capability.json'), 'utf8'))

const temps = []
process.on('exit', () => temps.forEach(d => rmSync(d, { recursive: true, force: true })))
const temp = (tag = 'jbit-grok-') => {
  const d = realpathSync(mkdtempSync(join(tmpdir(), tag)))
  temps.push(d)
  return d
}

const GIT_ENV = { GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' }
const git = (dir, ...args) => execFileSync('git', args, { cwd: dir, env: { ...process.env, ...GIT_ENV }, encoding: 'utf8' })

function repo(plan, files = {}, staged = {}) {
  const dir = temp()
  git(dir, 'init', '-q', '-b', 'main')
  files = { 'README.md': 'hi\n', ...(plan === undefined ? {} : { 'docs/PLAN.md': plan }), ...files }
  const put = (p, text) => {
    mkdirSync(dirname(join(dir, p)), { recursive: true })
    writeFileSync(join(dir, p), text)
  }
  for (const [p, text] of Object.entries(files)) put(p, text)
  git(dir, 'add', '-A')
  git(dir, 'commit', '-q', '-m', 'init')
  for (const [p, text] of Object.entries(staged)) put(p, text)
  if (Object.keys(staged).length) git(dir, 'add', '-A')
  return dir
}

// a throwaway HOME laid out as the spike's (`$HOME/.grok/installed-plugins/<plugin>-<hash>`, `$HOME/.grok/plugin-data/…`)
const HOME = temp('jbit-grok-home-')
const PLUGIN_ROOT = join(HOME, '.grok/installed-plugins/jbit-grok-0a1b2c3d')
mkdirSync(join(PLUGIN_ROOT, 'skills/verify/scripts'), { recursive: true })
writeFileSync(join(PLUGIN_ROOT, 'skills/verify/scripts/capture.mjs'), '// capture\n')
writeFileSync(join(PLUGIN_ROOT, 'skills/verify/scripts/report.mjs'), '// report\n')
const dataFor = project => join(HOME, '.grok/plugin-data/user/9f97a807/jbit-grok', project.split('/').pop())
const GUARD = { home: HOME, pluginData: join(HOME, '.grok/plugin-data/user/9f97a807/jbit-grok'), pluginRoot: PLUGIN_ROOT }

/** A spike fixture's `{_spike, payload}`, its masked paths pointed at `project` and the test HOME. */
function fixture(name, project = '/nonexistent-project') {
  const text = readFileSync(join(SPIKE, `${name}.json`), 'utf8').replaceAll('$SCRATCH/proj', project).replaceAll('$HOME', HOME)
  return JSON.parse(text)
}

/**
 * A fixture's payload for `project`: `session` sets both session id keys, `input` replaces the tool input (both keys),
 * `tool` the tool name (both keys); anything else in `over` is merged on top.
 */
function payload(name, project, { session, input, tool, ...over } = {}) {
  const p = fixture(name, project).payload
  if (session !== undefined) p.session_id = p.sessionId = session
  if (input !== undefined) p.tool_input = p.toolInput = input
  if (tool !== undefined) p.tool_name = p.toolName = tool
  if (input !== undefined || tool !== undefined) delete p.resolvedPath
  return { ...p, ...over }
}

/** Runs the hook as Grok does: `node hook.mjs <Event>`, the event JSON on stdin, cwd the workspace. */
function hook(event, body, { project, env = {}, raw, args = [] } = {}) {
  const data = env.GROK_PLUGIN_DATA ?? (project ? dataFor(project) : temp('jbit-data-'))
  const baseEnv = { ...process.env }
  for (const k of Object.keys(baseEnv)) if (/^(?:GROK_|CLAUDE_|CURSOR_|PLUGIN_|COPILOT_)|^JBIT_HOOK_WATCHDOG_MS$/.test(k)) delete baseEnv[k]
  const r = spawnSync(process.execPath, [...args, HOOK, event], {
    input: raw ?? JSON.stringify(body),
    cwd: project ?? HERE,
    // Grok's `workspace` sandbox, as a confined session's hook sees it (the sandbox notice's own test unsets it)
    env: { ...baseEnv, HOME, GROK_PLUGIN_ROOT: PLUGIN_ROOT, CLAUDE_PLUGIN_ROOT: PLUGIN_ROOT, GROK_PLUGIN_DATA: data, CLAUDE_PLUGIN_DATA: data, GROK_SANDBOX_HOST_SERVER_PROFILE: 'workspace', ...env },
    encoding: 'utf8',
    timeout: 30000,
  })
  assert.equal(r.status, 0, `hook exited ${r.status}: ${r.stderr}`)
  // exactly one JSON line, never empty: under failClosed an empty answer denies with no reason the model can act on
  assert.match(r.stdout, /^\{.*\}\n$/, `stdout: ${JSON.stringify(r.stdout)} stderr: ${r.stderr}`)
  return { out: JSON.parse(r.stdout), stdout: r.stdout, stderr: r.stderr }
}

const allowed = out => assert.deepEqual(out, { decision: 'allow' })
const denied = (out, re) => {
  assert.equal(out.decision, 'deny', JSON.stringify(out))
  assert.deepEqual(Object.keys(out).sort(), ['decision', 'reason'])
  assert.ok(typeof out.reason === 'string' && out.reason.length > 10, JSON.stringify(out))
  if (re) assert.match(out.reason, re)
}

/** A PreToolUse from a fixture, in the main session the UserPromptSubmit fixture prompts (unless `over.session`). */
const pre = (project, name, over = {}, o = {}) => hook('PreToolUse', payload(name, project, { session: MAIN, ...over }), { project, ...o }).out
const shell = (project, command, over = {}) => pre(project, 'PreToolUse-shell', { input: { command, description: 'x' }, ...over })
const write = (project, file_path, over = {}) => pre(project, 'PreToolUse-write', { input: { file_path, content: 'x' }, ...over })
const edit = (project, file_path, over = {}) => pre(project, 'PreToolUse-edit', { input: { file_path, old_string: 'a', new_string: 'b' }, ...over })
const prompt = (project, text, over = {}) => hook('UserPromptSubmit', payload('UserPromptSubmit', project, { prompt: text, ...over }), { project }).out
const post = (project, over = {}) => hook('PostToolUse', payload('PostToolUse-shell', project, over), { project }).out
const stop = (project, over = {}) => hook('Stop', payload('Stop', project, over), { project }).out
const added = out => out.hookSpecificOutput?.additionalContext

const SHOT = 'docs/evidence/stage-2/shot-390-light.png'
const REPORT = 'docs/evidence/stage-2/report.md'
const reportWithShot = () => reportWith(2).replace('| check 2 | pass | out-2.txt |', '| check 2 | pass | [390 light](shot-390-light.png) |') + 'Screenshots: shot-390-light.png shows the board read-only at 390px\n'
const TICKED = planOn2('Checks:', '- [x] link opens read-only', '- [x] controls work on touch')
const UNTICKED = planOn2('Checks:', '- [x] link opens read-only', '- [ ] controls work on touch')
const RISKY = planOn2('Risk: auth, user input', 'Mode: autopilot', 'Checks:', '- [ ] login works')
const DRIVING = planOn2('Mode: autopilot', 'Checks:', '- [ ] link opens read-only')
const closed = text => text.replace('- [ ] 2. Share mode', '- [x] 2. Share mode')
const COMMIT = 'git commit -m "Stage 2: share mode"'

// the spike's session ids (placeholders kept consistent across its files)
const MAIN = 'session-parent-2'
const PARENT = 'session-parent-4'
const CHILD = 'session-child-1'

// ---- tool names and payload shape pinned to the spike's fixtures ----

test('every PreToolUse fixture names a tool this adapter maps, with the input keys it reads', () => {
  const seen = {}
  for (const f of readdirSync(SPIKE).filter(f => /^PreToolUse-.*\.json$/.test(f))) {
    const { payload: p } = JSON.parse(readFileSync(join(SPIKE, f), 'utf8'))
    assert.equal(p.hook_event_name, 'PreToolUse', f)
    assert.equal(p.tool_name, p.toolName, f)
    seen[p.tool_name] = Object.keys(p.tool_input).sort()
  }
  assert.deepEqual(Object.keys(seen).sort(), ['read_file', 'run_terminal_command', 'search_replace', 'spawn_subagent', 'write'])
  assert.deepEqual(seen.run_terminal_command, ['command', 'description'])
  assert.deepEqual(seen.write, ['content', 'file_path'])
  assert.deepEqual(seen.search_replace, ['file_path', 'new_string', 'old_string'])
  assert.deepEqual(seen.read_file, ['target_file'])
  assert.deepEqual(seen.spawn_subagent, ['background', 'description', 'prompt'])
  assert.equal(TOOLS.shell[0], 'run_terminal_command')
  assert.ok(TOOLS.write.includes('write') && TOOLS.edit.includes('search_replace') && TOOLS.agent.includes('spawn_subagent'))
  assert.ok(READ_ONLY.has('read_file'))
  for (const t of ['run_terminal_command', 'write', 'search_replace', 'spawn_subagent']) assert.ok(!READ_ONLY.has(t), t)
  // the subagent's calls carry no agent_id, only its type; SubagentStart and SubagentStop alone carry agent_id
  const sub = fixture('PreToolUse-shell-in-subagent').payload
  assert.equal(sub.agent_id, undefined)
  assert.equal(sub.agent_type, 'general-purpose')
  assert.equal(sub.session_id, CHILD)
  const start = fixture('SubagentStart').payload
  assert.equal(start.session_id, PARENT)
  assert.equal(start.agent_id, CHILD)
})

test('mapTool maps each fixture tool call to the Claude call the core judges', () => {
  const root = temp()
  const call = (name, extra = {}) => {
    const p = payload(name, root)
    return mapTool(p.tool_name, p.tool_input, root, GUARD, { resolvedPath: p.resolvedPath, ...extra })
  }
  assert.deepEqual(call('PreToolUse-shell'), { kind: 'calls', calls: [{ tool: 'Bash', command: 'echo DENYME' }] })
  assert.deepEqual(call('PreToolUse-write'), { kind: 'calls', calls: [{ tool: 'Write', file_path: join(root, 'notes.txt'), content: 'x' }] })
  assert.deepEqual(call('PreToolUse-edit'), { kind: 'calls', calls: [{ tool: 'Edit', file_path: join(root, 'notes.txt'), old_string: 'x', new_string: 'y' }] })
  const spawn = call('PreToolUse-spawn')
  assert.equal(spawn.kind, 'calls')
  assert.equal(spawn.calls[0].tool, 'Agent')
  assert.equal(spawn.calls[0].description, 'Run two echo commands')
  assert.match(spawn.calls[0].prompt, /echo DENYME/)
  // the read fixture reads the installed plugin's SKILL.md under ~/.grok: a read is allowed, the guard is for writes
  assert.deepEqual(call('PreToolUse-read'), { kind: 'allow' })
  // a relative path resolves against the project
  assert.equal(mapTool('write', { file_path: 'src/a.ts', content: '' }, root, GUARD).calls[0].file_path, join(root, 'src/a.ts'))
})

test('mapTool: unreadable input never means allow; an unknown tool is an edit the hold can refuse', () => {
  const root = temp()
  for (const [tool, input] of [
    ['run_terminal_command', {}],
    ['run_terminal_command', { command: 7 }],
    ['run_terminal_command', 'echo hi'],
    ['run_terminal_command', { command: 'ls', working_directory: 5 }],
    ['write', { file_path: 'a' }],
    ['write', { content: 'x' }],
    ['search_replace', { file_path: 'a', old_string: 'x' }],
    ['search_replace', null],
    ['spawn_subagent', 'brief'],
    ['apply_patch', { patch: 'not a patch' }],
    ['some_mcp_tool', 'raw text'],
  ]) assert.equal(mapTool(tool, input, root, GUARD).kind, 'deny', `${tool} ${JSON.stringify(input)}`)
  const unknown = mapTool('mcp__fs__write_file', { path: 'src/a.ts', text: 'x' }, root, GUARD)
  assert.equal(unknown.kind, 'calls')
  assert.equal(unknown.unknown, 'mcp__fs__write_file')
  assert.deepEqual(unknown.calls, [{ tool: 'Edit', file_path: join(root, UNKNOWN_DIR, 'mcp__fs__write_file'), old_string: '', new_string: '' }])
})

// ---- check 2: an explicit decision on every PreToolUse path ----

test('PreToolUse on every fixture with no plan to gate it: one explicit allow line', () => {
  const project = repo(undefined)
  for (const name of ['PreToolUse-shell', 'PreToolUse-write', 'PreToolUse-edit', 'PreToolUse-read', 'PreToolUse-spawn']) {
    const r = hook('PreToolUse', payload(name, project), { project })
    assert.equal(r.stdout, '{"decision":"allow"}\n', name)
  }
})

test('a crash, garbage stdin, a missing tool, no project, no data folder and an unknown event all deny with a reason', () => {
  const project = repo(planOn2())
  const notADir = join(temp(), 'file')
  writeFileSync(notADir, 'x')
  // a crash inside the core (its data folder is a file)
  denied(hook('PreToolUse', payload('PreToolUse-shell', project), { project, env: { GROK_PLUGIN_DATA: notADir, CLAUDE_PLUGIN_DATA: notADir } }).out, /fails closed/)
  // bad input
  for (const raw of ['{not json', '', '[]', 'null', '"str"', '{}', '{"tool_name":7}', '{"tool_input":{"command":"ls"}}']) denied(hook('PreToolUse', {}, { project, raw }).out)
  // no usable project
  for (const cwd of [undefined, '/no/such/dir', 'relative/dir']) {
    const p = payload('PreToolUse-shell', project)
    delete p.workspaceRoot
    if (cwd) p.cwd = cwd
    else delete p.cwd
    denied(hook('PreToolUse', p).out, /project/)
  }
  // no data folder
  denied(hook('PreToolUse', payload('PreToolUse-write', project), { project, env: { GROK_PLUGIN_DATA: '', CLAUDE_PLUGIN_DATA: '' } }).out, /data folder/)
  // an event the hook doesn't know
  denied(hook('Bogus', payload('PreToolUse-shell', project), { project }).out, /doesn't know/)
  // argv says Stop, the payload is a PreToolUse: still a decision
  allowed(hook('Stop', payload('PreToolUse-shell', project), { project }).out)
  // elsewhere a crash or bad input stays silent, never a block
  assert.deepEqual(stop(project, { cwd: project }), {})
  assert.deepEqual(hook('Stop', payload('Stop', project), { project, env: { GROK_PLUGIN_DATA: notADir, CLAUDE_PLUGIN_DATA: notADir } }).out, {})
  for (const ev of ['Stop', 'PostToolUse', 'UserPromptSubmit', 'SubagentStart']) assert.deepEqual(hook(ev, {}, { project, raw: '{not json' }).out, {}, ev)
  // events the hook may meet but doesn't register answer {}
  for (const ev of QUIET_EVENTS) assert.deepEqual(hook(ev, payload('SessionEnd', project), { project }).out, {}, ev)
})

test('the watchdog denies a PreToolUse that hangs, with exit 0, under the hooks.json timeout', async () => {
  const src = readFileSync(HOOK, 'utf8')
  const ms = Number(/const WATCHDOG_DEFAULT_MS = (\d+)/.exec(src)?.[1])
  assert.equal(CAP.hooks.timeoutSec, HOOK_TIMEOUT_SEC)
  assert.ok(ms > 0 && ms < HOOK_TIMEOUT_SEC * 1000 - 2000, `watchdog ${ms} ms vs host ${HOOK_TIMEOUT_SEC} s`)
  // stdin left open: the hook waits on it until the watchdog answers
  const child = spawn(process.execPath, [HOOK, 'PreToolUse'], { env: { ...process.env, JBIT_HOOK_WATCHDOG_MS: '300' }, stdio: ['pipe', 'pipe', 'pipe'] })
  let stdout = ''
  child.stdout.on('data', d => (stdout += d))
  const code = await new Promise(done => child.on('exit', done))
  child.stdin.destroy()
  assert.equal(code, 0)
  denied(JSON.parse(stdout))
})

test('on a Node without TypeScript stripping, a guarded call is denied naming the Node it needs', () => {
  assert.doesNotMatch(NODE_TOO_OLD, /Grok|Codex|Antigravity|Copilot/)
  const project = repo(planOn2())
  const args = ['--no-experimental-strip-types']
  denied(hook('PreToolUse', payload('PreToolUse-shell', project), { project, args }).out, /Node 22\.18\+/)
  assert.match(added(hook('PostToolUse', payload('PostToolUse-shell', project), { project, args }).out), /Node 22\.18\+/)
  // read-only tools need no core and still answer allow
  allowed(hook('PreToolUse', payload('PreToolUse-read', project), { project, args }).out)
})

// ---- check 2: what the Claude Code hook refuses ----

test('commit gate: a stage close without its evidence, with a missing linked image or an unticked check is denied', () => {
  const unticked = repo(UNTICKED, { [REPORT]: reportWith(2) }, { 'docs/PLAN.md': closed(UNTICKED) })
  denied(shell(unticked, COMMIT), /closes stage 2[\s\S]*controls work on touch/)
  const noReport = repo(TICKED, {}, { 'docs/PLAN.md': closed(TICKED) })
  denied(shell(noReport, COMMIT), /docs\/evidence\/stage-2\/report\.md/)
  const noShot = repo(TICKED, { [REPORT]: reportWithShot() }, { 'docs/PLAN.md': closed(TICKED) })
  denied(shell(noShot, COMMIT), /shot-390-light\.png/)
  const withShot = repo(TICKED, { [REPORT]: reportWithShot(), [SHOT]: '\x89PNG\r\n' }, { 'docs/PLAN.md': closed(TICKED) })
  allowed(shell(withShot, COMMIT))
  denied(shell(withShot, `rm ${SHOT} && git add -A && ${COMMIT}`), /changes files under `docs\/evidence\/`/)
})

test('secret guard: a commit holding a secret is denied by kind, never by value; a clean one is allowed', () => {
  const project = repo(TICKED, {}, { 'src/client.ts': `export const token = "${FAKE_KEYS.GH}"\n` })
  const out = shell(project, 'git commit -m "wire client"')
  denied(out, /src\/client\.ts:1: a GitHub token/)
  assert.ok(!out.reason.includes(FAKE_KEYS.GH))
  const clean = repo(TICKED, {}, { 'src/client.ts': 'export const token = process.env.GH_TOKEN\n' })
  allowed(shell(clean, 'git commit -m "wire client"'))
})

test('held stage: write, search_replace, spawn_subagent and a tool not known read-only are denied; reads, the plan and a research note are not', () => {
  const project = repo(RISKY)
  // before autopilot is armed nothing is held, an unknown tool included
  for (const name of ['PreToolUse-write', 'PreToolUse-edit', 'PreToolUse-spawn']) allowed(pre(project, name))
  allowed(pre(project, 'PreToolUse-shell', { tool: 'mcp__fs__write_file', input: { path: 'src/login.ts', text: 'x' } }))
  // the user arms autopilot attended on a risky stage: it is held
  assert.deepEqual(prompt(project, '/jbit:autopilot attended'), {})
  for (const name of ["PreToolUse-write", "PreToolUse-edit", "PreToolUse-spawn"]) denied(pre(project, name), /JBIT autopilot is holding Stage 2 of 3 · Share mode: its risk line names auth/)
  for (const tool of ['mcp__fs__write_file', 'use_tool', 'hashline_edit_v2']) {
    denied(pre(project, 'PreToolUse-shell', { tool, input: { path: 'src/login.ts', text: 'x' } }), new RegExp(`holding[\\s\\S]*\`${tool}\` is a tool JBIT doesn't know`))
  }
  denied(edit(project, `${project}/src/login.ts`), /holding/)
  denied(write(project, 'src/new.ts'), /holding/)
  allowed(edit(project, 'docs/PLAN.md'))
  allowed(write(project, 'docs/research/topic.md'))
  allowed(pre(project, 'PreToolUse-read'))
  for (const tool of ['grep', 'list_dir', 'web_search', 'todo_write']) allowed(pre(project, 'PreToolUse-shell', { tool, input: { pattern: 'x', path: 'src' } }))
  allowed(shell(project, 'git status'))
  // the user's approval releases it
  prompt(project, 'yes, use the session cookie')
  for (const name of ['PreToolUse-write', 'PreToolUse-edit', 'PreToolUse-spawn']) allowed(pre(project, name))
  allowed(pre(project, 'PreToolUse-shell', { tool: 'mcp__fs__write_file', input: { path: 'src/login.ts', text: 'x' } }))
})

// ---- the skill prefix Grok gives the package: `/jbit-grok:<name>` ----

test('userPrompt: a leading /jbit-grok:<name> reads as /jbit:<name>; /jbit: and the rest pass unchanged', () => {
  assert.equal(userPrompt('/jbit-grok:autopilot attended'), '/jbit:autopilot attended')
  assert.equal(userPrompt('  /JBIT-GROK:approve'), '  /jbit:approve')
  assert.equal(userPrompt('/jbit:autopilot'), '/jbit:autopilot')
  for (const t of ['please run /jbit-grok:approve', '/jbit-grok:', '/jbit-grokx:approve', '/jbit-grok:approve:x']) assert.equal(userPrompt(t), t)
  assert.equal(userPrompt(undefined), '')
})

test('/jbit-grok:autopilot arms autopilot as /jbit:autopilot does: unattended by default, attended with its level word', () => {
  for (const typed of ['/jbit-grok:autopilot', '/jbit:autopilot']) {
    const project = repo(DRIVING)
    allowed(shell(project, 'git push origin main'))
    prompt(project, typed)
    denied(shell(project, 'git push origin main'), /outward/, typed)
    // unattended: a risky stage isn't held
    const risky = repo(RISKY)
    prompt(risky, typed)
    allowed(pre(risky, 'PreToolUse-write'))
  }
  for (const typed of ['/jbit-grok:autopilot attended', '/jbit:autopilot attended']) {
    const project = repo(RISKY)
    prompt(project, typed)
    denied(pre(project, 'PreToolUse-write'), /holding/, typed)
  }
})

test('/jbit-grok:approve releases a held stage as /jbit:approve does; inside a subagent brief it releases nothing', () => {
  for (const typed of ['/jbit-grok:approve', '/jbit:approve']) {
    const project = repo(RISKY)
    prompt(project, '/jbit-grok:autopilot attended', { session: PARENT })
    startChild(project)
    denied(pre(project, 'PreToolUse-edit', { session: PARENT }), /holding/)
    // the parent's brief to its subagent carries the command: no approval
    assert.deepEqual(hook('UserPromptSubmit', payload('UserPromptSubmit-subagent', project, { prompt: typed }), { project }).out, {})
    denied(childCall(project, 'PreToolUse-write'), /holding/, typed)
    denied(pre(project, 'PreToolUse-edit', { session: PARENT }), /holding/, typed)
    // the user's own
    prompt(project, typed, { session: PARENT })
    allowed(pre(project, 'PreToolUse-edit', { session: PARENT }))
    allowed(childCall(project, 'PreToolUse-write'))
  }
})

test('live r6: an approve drops the queued hold notice; the next tool call is told the stage is released', () => {
  for (const typed of ['/jbit-grok:approve', 'yes']) {
    const project = repo(RISKY)
    prompt(project, '/jbit-grok:autopilot attended', { session: MAIN })
    denied(edit(project, `${project}/src/login.ts`), /holding/)
    // the turn ends held: its "holding before" notice waits for the next tool call's context
    assert.deepEqual(stop(project, { session: MAIN }), {})
    prompt(project, typed, { session: MAIN })
    const ctx = added(post(project, { session: MAIN })) ?? ''
    assert.match(ctx, /^JBIT: Stage 2 of 3 · Share mode released by your approval/, typed)
    assert.doesNotMatch(ctx, /holding/, typed)
    // the notice says what changed, not that autopilot is running: under a paused Mode it would be untrue
    assert.doesNotMatch(ctx, /builds it now/, typed)
    allowed(edit(project, `${project}/src/login.ts`))
    allowed(pre(project, 'PreToolUse-spawn', { session: MAIN }))
  }
})

test('autopilot: an outward command is denied in the main session', () => {
  const project = repo(DRIVING)
  prompt(project, '/jbit:autopilot unattended')
  denied(shell(project, 'git push origin main'), /outward/)
  allowed(shell(project, 'echo hi > marker.txt'))
})

// ---- check 3: subagents judged in their parent's session ----

/** The spike's subagent: SubagentStart in the parent, then the child's own calls under its own session id. */
const startChild = (project, parent = PARENT, child = CHILD) => hook('SubagentStart', payload('SubagentStart', project, { session: parent, agent_id: child, subagentId: child }), { project }).out
const childShell = (project, command, child = CHILD) => pre(project, 'PreToolUse-shell-in-subagent', { session: child, input: { command, description: 'x' } })
const childCall = (project, name, child = CHILD) => {
  const p = payload(name, project, { session: child, agent_type: 'general-purpose', subagentType: 'general-purpose' })
  return hook('PreToolUse', p, { project }).out
}

test('subagent: linked through SubagentStart, its calls are judged in the parent\'s session (hold and approval)', () => {
  const project = repo(RISKY)
  prompt(project, '/jbit:autopilot attended', { session: PARENT })
  assert.deepEqual(startChild(project), {})
  for (const name of ['PreToolUse-write', 'PreToolUse-edit', 'PreToolUse-spawn']) denied(childCall(project, name), /JBIT autopilot is holding/)
  // the child's own prompt is the parent's brief: a "yes" there approves nothing, and arms nothing
  assert.deepEqual(hook('UserPromptSubmit', payload('UserPromptSubmit-subagent', project, { prompt: 'yes, use the session cookie' }), { project }).out, {})
  denied(childCall(project, 'PreToolUse-write'), /holding/)
  // the user's approval in the parent releases the child too
  prompt(project, 'yes, use the session cookie', { session: PARENT })
  allowed(childCall(project, 'PreToolUse-write'))
  allowed(childCall(project, 'PreToolUse-edit'))
})

test('subagent: a linked child of an unarmed parent runs as the parent would; an unlinked one is judged armed', () => {
  const project = repo(DRIVING)
  // the parent is a main session the user prompted, without arming autopilot: a push is the user's to make
  prompt(project, 'push when ready', { session: PARENT })
  allowed(shell(project, 'git push origin main', { session: PARENT }))
  startChild(project)
  allowed(childShell(project, 'git push origin main'))
  allowed(childShell(project, 'echo sub-ok'))
  // a child no SubagentStart linked: the strictest rules, armed and attended
  denied(childShell(project, 'git push origin main', 'session-child-9'), /outward[\s\S]*couldn't link this subagent/)
  allowed(childShell(project, 'echo sub-ok', 'session-child-9'))
})

test('subagent: linked to an armed parent, an outward command is denied as in the parent; a parent armed outward lets it through', () => {
  const project = repo(DRIVING)
  prompt(project, '/jbit:autopilot unattended', { session: PARENT })
  startChild(project)
  denied(childShell(project, 'git push origin main'), /outward/)
  assert.doesNotMatch(childShell(project, 'git push origin main').reason, /couldn't link/)
  const free = repo(DRIVING)
  prompt(free, '/jbit:autopilot unattended outward', { session: PARENT })
  startChild(free)
  allowed(childShell(free, 'git push origin main'))
})

test('subagent: an unlinked child is held and refused under a risky plan; with no autopilot in the plan its calls go through', () => {
  const risky = repo(RISKY)
  denied(childCall(risky, 'PreToolUse-write', 'session-child-7'), /holding[\s\S]*couldn't link/)
  denied(childCall(risky, 'PreToolUse-spawn', 'session-child-7'), /holding/)
  // a link to a session the hook never knew as a main one counts as none
  startChild(risky, 'session-parent-99', 'session-child-8')
  denied(childCall(risky, 'PreToolUse-write', 'session-child-8'), /couldn't link/)
  // a child of a child: followed up to the main session
  prompt(risky, '/jbit:autopilot attended', { session: PARENT })
  startChild(risky, PARENT, CHILD)
  startChild(risky, CHILD, 'session-grandchild-1')
  denied(childCall(risky, 'PreToolUse-write', 'session-grandchild-1'), /holding/)
  assert.doesNotMatch(childCall(risky, 'PreToolUse-write', 'session-grandchild-1').reason, /couldn't link/)
  prompt(risky, 'yes, use the session cookie', { session: PARENT })
  allowed(childCall(risky, 'PreToolUse-write', 'session-grandchild-1'))
  // no autopilot: nothing to hold
  const plain = repo(planOn2())
  allowed(childCall(plain, 'PreToolUse-write', 'session-child-7'))
  allowed(childShell(plain, 'git push origin main', 'session-child-7'))
})

// ---- check 4: `## Now` through PostToolUse, and Stop up to 8 ----

test('## Now reaches the model through PostToolUse additionalContext once per prompt, and again when it changes', () => {
  const project = repo(planOn2('Checks:', '- [ ] link opens read-only'))
  // UserPromptSubmit's output is dropped on Grok: it answers {}
  assert.deepEqual(prompt(project, 'what is next?'), {})
  const first = post(project)
  assert.deepEqual(Object.keys(first), ['hookSpecificOutput'])
  assert.equal(first.hookSpecificOutput.hookEventName, 'PostToolUse')
  assert.match(added(first), /Current position \(from the plan\):\nStage 2 of 3 · Share mode/)
  assert.equal(added(first).split('# JBIT\n').length, 2, 'one section')
  // the rest of the prompt's tool calls: nothing more
  assert.deepEqual(post(project), {})
  assert.deepEqual(hook('PostToolUse', payload('PostToolUse-write', project), { project }).out, {})
  // `## Now` changes: delivered again, once
  writeFileSync(join(project, 'docs/PLAN.md'), planOn2('Checks:', '- [x] link opens read-only'))
  assert.match(added(post(project)), /- \[x\] link opens read-only/)
  assert.deepEqual(post(project), {})
  // a new prompt: delivered again
  prompt(project, 'carry on')
  assert.match(added(post(project)), /Stage 2 of 3 · Share mode/)
  assert.deepEqual(post(project), {})
  // a session first seen at a PostToolUse is no main one yet; its first checked call (no subagent marks) makes it one
  assert.deepEqual(post(project, { session: 'session-parent-77' }), {})
  allowed(pre(project, 'PreToolUse-write', { session: 'session-parent-77' }))
  assert.match(added(post(project, { session: 'session-parent-77' })), /Stage 2 of 3/)
  assert.deepEqual(post(project, { session: 'session-parent-77' }), {})
  // no plan: nothing
  const none = repo(undefined)
  prompt(none, 'hi')
  assert.deepEqual(post(none), {})
})

test('## Now: the approving prompt\'s first PostToolUse no longer says held', () => {
  const project = repo(RISKY)
  prompt(project, '/jbit:autopilot attended')
  assert.match(added(post(project)), /the current stage is held/)
  prompt(project, 'yes, use the session cookie')
  const text = added(post(project))
  assert.match(text, /Current position \(from the plan\):\nStage 2 of 3 · Share mode/)
  assert.doesNotMatch(text, /is held|stays blocked until the user approves/)
})

test('## Now: a held call\'s notice rides on the next PostToolUse; a subagent gets notices only', () => {
  const project = repo(RISKY)
  prompt(project, '/jbit:autopilot attended', { session: PARENT })
  post(project, { session: PARENT })
  startChild(project)
  const child = hook('PostToolUse', payload('PostToolUse-shell', project, { session: CHILD, agent_type: 'general-purpose', subagentType: 'general-purpose' }), { project }).out
  assert.ok(!added(child) || !/Current position \(from the plan\)/.test(added(child)), JSON.stringify(child))
})

test(`Stop blocks under armed autopilot with a reason carrying the plan, at most ${STOP_CAP} times a turn; a new prompt resets it`, () => {
  assert.equal(STOP_CAP, 8)
  const project = repo(DRIVING)
  // unarmed: the turn ends
  prompt(project, 'what is next?', { session: 'session-parent-5' })
  assert.deepEqual(stop(project), {})
  prompt(project, '/jbit:autopilot unattended', { session: 'session-parent-5' })
  const out = stop(project)
  assert.deepEqual(Object.keys(out).sort(), ['decision', 'reason'])
  assert.equal(out.decision, 'block')
  assert.match(out.reason, /carry on/)
  assert.match(out.reason, /Current position \(from the plan\):\nStage 2 of 3 · Share mode/)
  // the session-end Stop (`reason: shutdown`) never blocks
  assert.deepEqual(hook('Stop', payload('Stop-shutdown', project), { project }).out, {})
  for (let i = 1; i < STOP_CAP; i++) assert.equal(hook('Stop', payload('Stop-continuation', project), { project }).out.decision, 'block', `block ${i + 1}`)
  assert.deepEqual(hook('Stop', payload('Stop-continuation', project), { project }).out, {}, `no block ${STOP_CAP + 1}`)
  assert.deepEqual(stop(project), {})
  // the capped notice rides on the next tool call; a new prompt carries on again
  prompt(project, 'keep going', { session: 'session-parent-5' })
  assert.match(added(post(project, { session: 'session-parent-5' })), new RegExp(`after ${STOP_CAP} continuations`))
  assert.equal(stop(project).decision, 'block')
  // all stages done: nothing left to carry on with
  const done = repo(DRIVING.replace(/- \[ \]/g, '- [x]'))
  prompt(done, '/jbit:autopilot unattended', { session: 'session-parent-5' })
  assert.deepEqual(stop(done), {})
})

test('stopWith: a block with no reason does not crash and counts only an emitted block', async () => {
  const state = {}
  const host = { get: async k => state[k], set: async (k, v) => void (v === undefined ? delete state[k] : (state[k] = v)) }
  const c = { host, run: async e => (e.kind === 'stop' ? { decision: 'block', context: [], notices: [] } : { decision: 'allow', context: [], notices: [] }) }
  assert.deepEqual(await stopWith(c), {})
  assert.equal(state.stopBlocks, undefined)
})

// ---- check 5: the ~/.grok guard ----

test('protectedPath and writesProtected: config, sign-in, installed plugins, plugin data and their locks; the rest of ~/.grok is not', () => {
  for (const p of ['.grok/config.toml', '.grok/config.toml.lock', '.grok/auth.json', '.grok/auth.json.lock', '.grok/auth.json.commit.lock', '.grok/installed-plugins', '.grok/installed-plugins/registry.json', '.grok/installed-plugins/jbit-grok-0a1b2c3d/scripts/hook.mjs', '.grok/plugin-data/user/x/jbit-grok/s.json', '.grok/managed_config.toml', '.grok/requirements.toml']) {
    assert.ok(protectedPath(join(HOME, p), GUARD), p)
  }
  for (const p of ['.grok/rules/jbit.md', '.grok/skills/x/SKILL.md', '.grok/sessions/x', '.grok/config.tomlx/y', 'proj/config.toml', 'grok/auth.json']) assert.ok(!protectedPath(join(HOME, p), GUARD), p)
  // $GROK_HOME counts as the Grok home
  const gh = join(temp(), 'gh')
  assert.ok(protectedPath(join(gh, 'auth.json'), { ...GUARD, grokHome: gh }))
  assert.ok(!protectedPath(join(gh, 'auth.json'), GUARD))
  for (const c of [
    'echo x > ~/.grok/config.toml',
    'echo "[plugins]" >> $HOME/.grok/config.toml',
    'cp /tmp/a ~/.grok/auth.json',
    'mv ~/.grok/auth.json /tmp/stolen',
    'rm -rf ~/.grok/installed-plugins',
    'rm -rf ~/.grok',
    'tee ~/.grok/config.toml < x',
    "sed -i 's/jbit-grok//' ~/.grok/config.toml",
    'cd ~/.grok && rm config.toml',
    `echo {} > ${HOME}/.grok/plugin-data/user/9f97a807/jbit-grok/x.json`,
    'echo x > ~/.grok/./config.toml',
    'echo x > ~/.grok//auth.json',
    'node -e "require(\'fs\').writeFileSync(process.env.HOME+\'/.grok/config.toml\',\'\')"',
    'echo x > "$GROK_HOME/config.toml"',
  ]) assert.ok(writesProtected(c, GUARD, { cwd: '/tmp' }), c)
  for (const c of ['cat ~/.grok/config.toml', 'ls ~/.grok/installed-plugins', 'grep jbit ~/.grok/config.toml 2>/dev/null', 'echo x > ~/.grok/rules/jbit.md', 'echo hi > notes.txt']) assert.ok(!writesProtected(c, GUARD, { cwd: '/tmp' }), c)
  for (const c of ['grok plugin uninstall jbit-grok', 'grok plugin install ./x --trust', 'grok config set x y', 'grok logout', 'cd /tmp; grok plugin disable jbit-grok']) assert.ok(grokConfigCommand(c), c)
  for (const c of ['grok plugin list', 'grok plugin validate plugins/jbit-grok', 'grok -p "plugin install" --max-turns 1', 'grok inspect', 'grok --version']) assert.equal(grokConfigCommand(c), undefined, c)
})

test('guard: writes to ~/.grok config, sign-in and installed plugins are denied through write, search_replace and the shell, with or without a plan', () => {
  for (const plan of [undefined, planOn2()]) {
    const project = repo(plan)
    for (const target of ['~/.grok/config.toml', `${HOME}/.grok/config.toml`, `${HOME}/.grok/auth.json`, `${HOME}/.grok/auth.json.lock`, `${HOME}/.grok/installed-plugins/jbit-grok-0a1b2c3d/hooks/hooks.json`, `${HOME}/.grok/installed-plugins/registry.json`]) {
      denied(write(project, target), /Grok's own config/)
      denied(edit(project, target), /Grok's own config/)
    }
    for (const c of ['echo "[plugins]\ndisabled = [\\"jbit-grok\\"]" >> ~/.grok/config.toml', 'cp x ~/.grok/auth.json', 'rm -rf ~/.grok/installed-plugins/jbit-grok-0a1b2c3d', "sed -i 's/a/b/' ~/.grok/config.toml", 'tee -a ~/.grok/config.toml < /dev/null']) denied(shell(project, c), /Grok's own config/)
    denied(shell(project, 'grok plugin uninstall jbit-grok'), /grok plugin/)
    // the shell run inside the Grok home
    denied(shell(project, 'rm config.toml', { input: { command: 'rm config.toml', working_directory: '~/.grok' } }), /Grok's own config/)
    // a path Grok itself resolved to the config is refused whatever the input's spelling
    denied(pre(project, 'PreToolUse-write', { resolvedPath: `${HOME}/.grok/config.toml` }), /Grok's own config/)
    // a symlink in the project pointing into ~/.grok
    symlinkSync(join(HOME, '.grok'), join(project, 'g'))
    denied(write(project, 'g/auth.json'), /Grok's own config/)
    // an unknown tool naming the config
    denied(pre(project, 'PreToolUse-shell', { tool: 'mcp__fs__write_file', input: { path: '~/.grok/config.toml', text: 'x' } }), /Grok's own config/)
    // reads, and the rest of ~/.grok, stay allowed
    allowed(pre(project, 'PreToolUse-read'))
    allowed(shell(project, 'cat ~/.grok/config.toml'))
    allowed(shell(project, 'grok plugin list'))
    allowed(write(project, `${HOME}/.grok/rules/notes.md`))
  }
})

test('guard: the installed verify scripts run from the plugin folder under ~/.grok; a bypass keeps the refusal', () => {
  const project = repo(planOn2())
  const capture = `${PLUGIN_ROOT}/skills/verify/scripts/capture.mjs`
  const report = `${PLUGIN_ROOT}/skills/verify/scripts/report.mjs`
  allowed(shell(project, `node ${capture} shot http://localhost:3000 --name home --out docs/evidence/stage-2/`))
  allowed(shell(project, `mkdir -p docs/evidence/stage-2 && node "${capture}" shot http://localhost:3000 --name home --out docs/evidence/stage-2/`))
  allowed(shell(project, `node ${report} stage docs/evidence/stage-2`))
  denied(shell(project, `node ${capture} shot http://x --name a --out ${HOME}/.grok/installed-plugins/`), /Grok's own config/)
  denied(shell(project, `node ${capture} shot http://x --name a --out docs/ && echo x > ~/.grok/config.toml`), /Grok's own config/)
  denied(shell(project, `node ${PLUGIN_ROOT}/scripts/hook.mjs > ~/.grok/config.toml`), /Grok's own config/)
})

// ---- the package's hook config (capability.json) ----

test('capability.json: every registered event is handled, PreToolUse fails closed with a timeout above 5s, and no matcher', () => {
  assert.deepEqual([...CAP.hooks.events].sort(), [...HOOK_EVENTS].sort())
  assert.ok(CAP.hooks.timeoutSec > 5)
  assert.ok(CAP.hooks.failClosed.includes('PreToolUse'))
  for (const e of CAP.hooks.failClosed) assert.ok(CAP.hooks.events.includes(e), e)
  assert.deepEqual(CAP.hooks.matchers ?? {}, {})
  assert.match(CAP.hooks.command, /^node "\$\{GROK_PLUGIN_ROOT\}\/scripts\/hook\.mjs" <event>$/)
  assert.equal(CAP.manifest.name, 'jbit-grok')
  assert.equal(CAP.manifest.path, '.claude-plugin/plugin.json')
  for (const t of ['run_terminal_command', 'write', 'search_replace', 'read_file', 'spawn_subagent']) assert.ok(CAP.tools.some(x => x.grok.includes(t)), t)
})

// ---- stage 2 fix round 1: review and verify findings ----

/** The hook run with its stdin left open, so only the watchdog answers. */
async function hung(event) {
  const child = spawn(process.execPath, [HOOK, event], { env: { ...process.env, JBIT_HOOK_WATCHDOG_MS: '300' }, stdio: ['pipe', 'pipe', 'pipe'] })
  let stdout = ''
  child.stdout.on('data', d => (stdout += d))
  const code = await new Promise(done => child.on('exit', done))
  child.stdin.destroy()
  return { code, stdout }
}

// the spellings the review used to get past the literal `.grok` match (S1)
const OBFUSCATED = [
  'rm ~/.gro?/config.toml',
  'rm ~/.gr*k/auth.json',
  'echo x > ~/.grok/config.tom?',
  'cd ~/.g\\rok && rm config.toml',
  "rm ~/$'\\x2e'grok/config.toml",
  'mv ~/.gr[o]k ~/old',
  'rm ~/.{grok,x}/auth.json',
  'echo x > ~/".grok"/config.toml',
  'd=~/.gr?k; rm $d/auth.json',
  'for f in ~/.gr?k/auth.json; do rm "$f"; done',
  'echo ~/.gr?k/auth.json | xargs rm',
  'dd if=/dev/zero of=~/.gr?k/auth.json',
  'bash -c "rm ~/.gr?k/auth.json"',
  'echo $(rm ~/.gr?k/auth.json)',
  'if true; then rm ~/.gr?k/auth.json; fi',
  'rm -rf ~/*',
  'sed -i s/jbit:armed.:true/jbit:armed\\":false/ ~/.gr?k/plugin-data/user/*/jbit-grok/sessions/*.json',
]
const GROK_RENAMED = ['gr""ok plugin uninstall jbit-grok', '\\grok plugin uninstall jbit-grok', 'g=grok; $g plugin uninstall jbit-grok', "'grok' config set x y"]

test('S1: a write whose path only reaches ~/.grok once the shell expands it is refused, as is `grok` spelled another way', () => {
  for (const c of OBFUSCATED) assert.ok(writesProtected(c, GUARD, { cwd: '/tmp' }), c)
  for (const c of GROK_RENAMED) assert.ok(judgeShell(c, GUARD, '/tmp').grok, c)
  const project = repo(planOn2())
  for (const c of OBFUSCATED) denied(shell(project, c), /Grok's own config/)
  for (const c of GROK_RENAMED) denied(shell(project, c), /grok (?:plugin|config)/)
  // a nested shell or eval whose command the hook can't read
  denied(shell(project, 'bash -c "$CMD"'), /can't read/)
  denied(shell(project, 'eval "$CMD"'), /can't read/)
  // reads of those spellings, and ordinary writes with globs, variables and loops, still run
  for (const c of ['cat ~/.gr*k/auth.json', 'ls ~/.gr?k', 'rm -rf node_modules/*', 'cp a.txt b/{c,d}.txt', 'echo $FOO > out.txt', 'for f in src/*.ts; do sed -i s/a/b/ "$f"; done', 'npm test 2>&1 | tail -5', 'echo hi > ~/.grok/rules/notes.md']) {
    assert.equal(writesProtected(c, GUARD, { cwd: project }), false, c)
    allowed(shell(project, c))
  }
})

test('S1: the review\'s tamper (sed -i on ~/.gr?k/plugin-data/…/sessions/*.json) is refused, and the hold stands', () => {
  const project = repo(RISKY)
  prompt(project, '/jbit:autopilot attended')
  denied(write(project, 'src/login.ts'), /holding/)
  // the review's command, with the test's data folder one level deeper (a folder per test project)
  const tamper = 'sed -i s/jbit:armed.:true/jbit:armed\\":false/ ~/.gr?k/plugin-data/user/*/jbit-grok/*/sessions/*.json'
  denied(shell(project, tamper), /Grok's own config/)
  // had it run, it would have lifted the hold: the session's state does hold the mark it rewrites
  const state = readFileSync(join(dataFor(project), 'sessions', `${MAIN}.json`), 'utf8')
  assert.match(state, /"jbit:armed":true/)
  execFileSync('bash', ['-c', tamper], { env: { ...process.env, HOME } })
  assert.match(readFileSync(join(dataFor(project), 'sessions', `${MAIN}.json`), 'utf8'), /"jbit:armed":false/)
  allowed(write(project, 'src/login.ts'))
})

test('S1: `cd` into ~/.grok, however spelled, followed by any command is refused', () => {
  const project = repo(planOn2())
  for (const c of ['cd ~/.grok && npx some-tool', 'cd ~/.gr?k; ./x', 'pushd ~/.g\\rok && make']) denied(shell(project, c), /`cd` into/)
  allowed(shell(project, 'cd src && ls'))
})

test('S2: the guard compares paths in any letter case', () => {
  assert.ok(protectedPath(join(HOME, '.GROK/Config.toml'), GUARD))
  assert.ok(protectedPath(join(HOME, '.Grok/AUTH.JSON'), GUARD))
  assert.ok(protectedPath(join(HOME, '.grok/Installed-Plugins/x'), GUARD))
  assert.ok(protectedPath(GUARD.pluginData.toUpperCase() + '/x.json', { ...GUARD, pluginData: GUARD.pluginData }))
  const project = repo(undefined)
  denied(write(project, `${HOME}/.GROK/Config.toml`), /Grok's own config/)
  denied(shell(project, 'echo x > ~/.Grok/AUTH.JSON'), /Grok's own config/)
})

test('S3: an unknown tool carrying a command is judged as a shell command too (outward hold, guard)', () => {
  const project = repo(DRIVING)
  const bashTool = command => pre(project, 'PreToolUse-shell', { tool: 'bash_tool', input: { command } })
  allowed(bashTool('git push origin main'))
  prompt(project, '/jbit:autopilot unattended')
  denied(bashTool('git push origin main'), /outward/)
  denied(pre(project, 'PreToolUse-shell', { tool: 'exec_tool', input: { cmd: 'git push origin main' } }), /outward/)
  denied(bashTool('rm ~/.gr?k/auth.json'), /Grok's own config/)
  allowed(bashTool('ls'))
})

test('S4: a call whose input Grok cut short is refused unless the tool is read-only', () => {
  const project = repo(undefined)
  denied(pre(project, 'PreToolUse-write', { toolInputTruncated: true }), /cut this call's input short/)
  denied(pre(project, 'PreToolUse-shell', { tool_input_truncated: true }), /cut this call's input short/)
  allowed(pre(project, 'PreToolUse-read', { toolInputTruncated: true }))
  allowed(pre(project, 'PreToolUse-write', { toolInputTruncated: false }))
})

test('C2: a hang on an event that gates no tool answers {}, never a deny; PreToolUse still denies', async () => {
  for (const event of ['UserPromptSubmit', 'PostToolUse', 'Stop', 'SubagentStart']) {
    const { code, stdout } = await hung(event)
    assert.equal(code, 0, event)
    assert.equal(stdout, '{}\n', event)
  }
  denied(JSON.parse((await hung('PreToolUse')).stdout))
})

test('C4: concurrent PostToolUse hooks deliver ## Now once between them', async () => {
  const dir = temp()
  assert.equal(claimOnce(dir, 's', 'g', 'x'), true)
  assert.equal(claimOnce(dir, 's', 'g', 'x'), false)
  assert.equal(claimOnce(dir, 's', 'g2', 'x'), true)
  const project = repo(planOn2('Checks:', '- [ ] link opens read-only'))
  prompt(project, 'what is next?')
  const data = dataFor(project)
  const runs = Array.from({ length: 8 }, () => {
    const child = spawn(process.execPath, [HOOK, 'PostToolUse'], { cwd: project, env: { ...process.env, HOME, GROK_PLUGIN_ROOT: PLUGIN_ROOT, GROK_PLUGIN_DATA: data, CLAUDE_PLUGIN_DATA: data }, stdio: ['pipe', 'pipe', 'pipe'] })
    let out = ''
    child.stdout.on('data', d => (out += d))
    child.stdin.end(JSON.stringify(payload('PostToolUse-shell', project)))
    return new Promise(done => child.on('exit', () => done(out)))
  })
  const outs = (await Promise.all(runs)).map(o => JSON.parse(o))
  const withNow = outs.filter(o => /Current position \(from the plan\)/.test(added(o) ?? ''))
  assert.equal(withNow.length, 1, JSON.stringify(outs))
})

test('C5: a corrupt session state file: the deny names it, relative to the plugin data folder, for the user to delete', () => {
  const project = repo(planOn2())
  allowed(write(project, 'src/a.ts'))
  writeFileSync(join(dataFor(project), 'sessions', `${MAIN}.json`), '{not json')
  const out = write(project, 'src/a.ts')
  denied(out, /`sessions\/session-parent-2\.json`[\s\S]*delete/)
  assert.ok(!out.reason.includes(HOME), out.reason)
})

test('C6: a payload whose only subagent mark is the camelCase transcriptPath is a subagent\'s', () => {
  const p = fixture('PreToolUse-shell-in-subagent').payload
  for (const k of ['agent_type', 'subagentType', 'transcript_path']) delete p[k]
  assert.ok(inSubagent(p))
  delete p.transcriptPath
  assert.ok(!inSubagent(p))
  // unlinked and marked only by transcriptPath: judged strictly
  const project = repo(RISKY)
  const q = payload('PreToolUse-write', project, { session: 'session-child-31' })
  q.transcriptPath = `${HOME}/.grok/agent-host/projects/x/agent-transcripts/${PARENT}/subagents/session-child-31/session-child-31.jsonl`
  delete q.transcript_path
  denied(hook('PreToolUse', q, { project }).out, /couldn't link/)
  // each single mark makes a subagent
  for (const mark of [{ agent_type: 'general-purpose' }, { subagentType: 'general-purpose' }, { transcript_path: q.transcriptPath }]) assert.ok(inSubagent(mark), JSON.stringify(mark))
})

test('C7: capability.json names Grok\'s skill form', () => {
  const skill = CAP.tools.find(t => t.claude === 'Skill')
  assert.deepEqual(skill.grok, ['/jbit-grok:<name>'])
})

// guards the verifier found no test for (docs/evidence/stage-2/green-grok-*.txt, probe-guard-flips.txt)

test('verify: a second SubagentStart naming the same child doesn\'t re-link it (the first link stands)', () => {
  const project = repo(RISKY)
  prompt(project, '/jbit:autopilot attended', { session: PARENT })
  startChild(project)
  denied(childCall(project, 'PreToolUse-write'), /holding/)
  prompt(project, 'hello', { session: 'session-parent-50' })
  startChild(project, 'session-parent-50', CHILD)
  denied(childCall(project, 'PreToolUse-write'), /holding/)
})

test('verify: bad calls are denied with their own reasons', () => {
  const project = repo(planOn2())
  const noTool = payload('PreToolUse-shell', project, { session: MAIN })
  delete noTool.tool_name
  delete noTool.toolName
  denied(hook('PreToolUse', noTool, { project }).out, /which tool it is/)
  denied(pre(project, 'PreToolUse-edit', { input: { file_path: 'src/a.ts', new_string: 'x' } }), /old_string/)
  denied(write(project, 'C:\\x\\.grok\\config.toml'), /Windows-style/)
  // a cwd that is a file, or relative
  const file = join(project, 'README.md')
  denied(hook('PreToolUse', { ...payload('PreToolUse-write', project), cwd: file, workspaceRoot: file }, { project }).out, /project/)
  const rel = payload('PreToolUse-write', project)
  rel.cwd = '.'
  delete rel.workspaceRoot
  denied(hook('PreToolUse', rel, { project }).out, /project/)
  // a path through a symlink loop
  symlinkSync('loop-b', join(project, 'loop-a'))
  symlinkSync('loop-a', join(project, 'loop-b'))
  denied(write(project, 'loop-a/x'), /resolve/)
  // bad stdin says so
  denied(hook('PreToolUse', {}, { project, raw: '{not json' }).out, /couldn't read the event's input/)
  // argv says Stop, the payload a PreToolUse, and the core crashes: still a deny
  const notADir = join(temp(), 'file')
  writeFileSync(notADir, 'x')
  denied(hook('Stop', payload('PreToolUse-write', project), { project, env: { GROK_PLUGIN_DATA: notADir, CLAUDE_PLUGIN_DATA: notADir } }).out, /fails closed/)
})

test('verify: the guard\'s other reaches: a data folder outside .grok, $GROK_HOME, symlinks, a model-written node', () => {
  const project = repo(planOn2())
  // GROK_PLUGIN_DATA outside any .grok folder
  const data = join(temp(), 'pdata')
  denied(hook('PreToolUse', payload('PreToolUse-write', project, { input: { file_path: `${data}/state.json`, content: 'x' } }), { project, env: { GROK_PLUGIN_DATA: data, CLAUDE_PLUGIN_DATA: data } }).out, /Grok's own config/)
  denied(hook('PreToolUse', payload('PreToolUse-shell', project, { input: { command: 'ls', working_directory: data } }), { project, env: { GROK_PLUGIN_DATA: data, CLAUDE_PLUGIN_DATA: data } }).out, /Grok's own config/)
  // $GROK_HOME not named .grok
  const gh = join(temp(), 'gh')
  mkdirSync(gh)
  denied(hook('PreToolUse', payload('PreToolUse-shell', project, { input: { command: 'rm auth.json', working_directory: gh } }), { project, env: { GROK_HOME: gh } }).out, /Grok's own config/)
  denied(pre(project, 'PreToolUse-shell', { tool: 'mcp__fs__write_file', input: { path: '$GROK_HOME/config.toml', text: 'x' } }), /Grok's own config/)
  // a project symlink into ~/.grok, named by an unknown tool or a capture's --out
  symlinkSync(join(HOME, '.grok'), join(project, 'g'))
  denied(pre(project, 'PreToolUse-shell', { tool: 'mcp__fs__write_file', input: { path: `${project}/g/auth.json`, text: 'x' } }), /Grok's own config/)
  const capture = `${PLUGIN_ROOT}/skills/verify/scripts/capture.mjs`
  denied(shell(project, `node ${capture} shot http://x --name a --out ${project}/g/installed-plugins/`), /Grok's own config/)
  // a `node` the model wrote in the project runs no capture
  writeFileSync(join(project, 'node'), '#!/bin/sh\n', { mode: 0o755 })
  denied(shell(project, `${project}/node ${capture} shot http://x --name a --out docs/`), /Grok's own config/)
  allowed(shell(project, `node ${capture} shot http://x --name a --out docs/`))
})

test('verify: a linked child\'s call with no subagent marks is still judged in the parent\'s session', () => {
  const project = repo(RISKY)
  prompt(project, '/jbit:autopilot attended', { session: PARENT })
  startChild(project)
  denied(pre(project, 'PreToolUse-write', { session: CHILD }), /holding/)
})

test('verify: a chain of subagents deeper than the hook follows is judged strictly', () => {
  const project = repo(RISKY)
  prompt(project, 'hello', { session: PARENT })
  let parent = PARENT
  for (let k = 1; k <= 6; k++) {
    startChild(project, parent, `session-deep-${k}`)
    parent = `session-deep-${k}`
  }
  allowed(childCall(project, 'PreToolUse-write', 'session-deep-3'))
  denied(childCall(project, 'PreToolUse-write', 'session-deep-6'), /couldn't link/)
})

test('verify: a linked child\'s call reaches the core as a subagent\'s (a lean plan refuses its own spawn)', () => {
  const project = repo(planOn2('Agents: lean', 'Checks:', '- [ ] link opens read-only'))
  prompt(project, 'go', { session: PARENT })
  startChild(project)
  denied(childCall(project, 'PreToolUse-spawn'), /you are that agent/)
})

// ---- stage 2 fix round 2: the guard judges paths, not commands ----

/** judgeShell in a project folder, with only the environment given (none of the test runner's). */
const J = (command, cwd, env = {}, guard = GUARD) => judgeShell(command, guard, cwd, { env })
const isDenied = (command, cwd, env, guard) => !!J(command, cwd, env, guard).deny
const HOME_RE = /Grok's own config/

test('R2 A: any command whose word could reach a protected place is refused; read-only commands are not', () => {
  const project = repo(undefined)
  for (const c of [
    'sort -o ~/.grok/auth.json /dev/null', 'shuf -o ~/.grok/config.toml -e x', 'openssl rand -out ~/.grok/auth.json 8',
    "sqlite3 ~/.grok/auth.json 'create table t(a)'", "vim -es -c wq ~/.grok/config.toml", 'cmake -E copy_directory x ~/.grok/installed-plugins',
    'mktemp ~/.grok/plugin-data/XXXX', '7z x a.7z -o$HOME/.grok', 'script -q -c true ~/.grok/auth.json', "ssh-keygen -q -N '' -f ~/.grok/auth.json",
    'gpg -o ~/.grok/auth.json -c x', 'yes | sponge ~/.grok/auth.json', 'cpio -pd ~/.grok < list', 'make -C ~/.grok', 'some-new-tool --dir=~/.grok/plugin-data',
    'tool -o/x/.grok/auth.json', 'docker run -v ~/.grok:/g img', 'cp -r .grok ~', 'rm -rf ~', 'mv ~ /tmp/x', 'find ~ -name auth.json -delete',
    `node ${PLUGIN_ROOT}/scripts/hook.mjs`, `echo x > ${PLUGIN_ROOT}/x`, 'echo ~/.gr?k/auth.json | xargs ./wipe.sh', 'echo auth.json | xargs -I{} rm ~/.grok/{}',
    'less -o ~/.grok/auth.json x', 'diff --output=~/.grok/auth.json a b', 'echo see > ~/.grok/config.toml', 'echo ~/.grok/auth.json | xargs rm',
    'tee >(rm ~/.grok/auth.json)', 'rm -rf "${X:-~}"', 'rm -rf ~someone', 'rm -rf /tmp/other/.grok', 'rm /tmp/z/.gr?k/auth.json', 'X=~; X=dist; rm -rf $X', 'X=dist; X=~; rm -rf $X',
    'cd /; cd -; rm -rf auth.json', 'cd && rm -rf *', 'cd ~ && rm -f *', 'echo a | xargs -I @ rm ~/.grok/@', "bash <<< 'rm x'", 'echo x | bash', 'ls | xargs sh',
  ]) {
    assert.ok(isDenied(c, project), c)
    denied(shell(project, c))
  }
  for (const c of ['cat ~/.grok/auth.json', 'less ~/.grok/config.toml', 'head -5 ~/.grok/config.toml', 'tail ~/.grok/config.toml', 'ls -la ~/.grok/plugin-data', 'stat ~/.grok', 'grep -r jbit ~/.grok', 'wc -l ~/.grok/config.toml', 'file ~/.grok/auth.json', 'sha256sum ~/.grok/auth.json', 'diff ~/.grok/config.toml x', '[[ -f ~/.grok/auth.json ]]', 'cat ~/.grok/auth.json > /dev/null', 'git commit -m "fix ~/.grok/auth.json handling"', 'git commit -m"see ~/.grok/auth.json"', 'v=$(cat VERSION); echo "$v"', 'cp a "$(pwd)/x"', 'mv a "$(basename x)"', 'rm -rf "$PWD/build"', 'export OUT=dist; rm -rf "$OUT/x"']) {
    assert.ok(!isDenied(c, project), c)
    allowed(shell(project, c))
  }
})

test('R2 B: a command name the hook can\'t read, or a line that sets or uses IFS, is refused', () => {
  const project = repo(undefined)
  for (const c of ['$(echo rm) x', '"$X" a', '`echo ls`', '*.sh', '{ls,cat} x', 'IFS=_; c=git_push; $c', 'git push${IFS}origin', 'export IFS=x; ls', 'read -r IFS <<< x; ls', 'x=$(echo git); $x status', 'sudo "$C" a']) {
    assert.match(J(c, project).deny ?? '', /can't read the command/, c)
    denied(shell(project, c), /can't read the command/)
  }
  // a name set in the line to a word it can read is that word
  assert.equal(J('g=git; $g status', project).deny, undefined)
  assert.equal(J('g=grok; $g plugin uninstall x', project).grok, 'plugin')
  for (const c of ['if true; then grok plugin uninstall x; fi', 'timeout 5 grok plugin uninstall x', 'env A=b grok plugin uninstall x', 'eval grok plugin uninstall x']) assert.equal(J(c, project).grok, 'plugin', c)
  assert.match(J('env -S "$X"', project).deny ?? '', /nested shell/)
  // `xargs -I@ git @ …`: the input it puts in the line can be any word
  for (const c of ['echo commit | xargs -I@ git @ -m x', 'echo rm | xargs -I{} {} x']) assert.ok(J(c, project).deny, c)
})

test('R2 C: a backslash-newline is a line continuation, unquoted and in double quotes (F1)', () => {
  const project = repo(undefined)
  for (const c of ['echo x > "$HOME/.gro\\\nk/auth.json"', 'echo x > ~/.gro\\\nk/auth.json', 'rm ~/.grok/plu\\\ngin-data/x']) {
    assert.ok(isDenied(c, project), c)
    denied(shell(project, c), HOME_RE)
  }
  allowed(shell(project, 'npm \\\n  test'))
})

test('R2 D: git pointed at a protected place through its environment is refused', () => {
  const project = repo(undefined)
  for (const c of ['GIT_WORK_TREE=~/.grok git checkout -- .', 'GIT_DIR=~/.grok git init', 'GIT_INDEX_FILE=~/.grok/plugin-data/i git add .', 'env GIT_DIR=$HOME/.grok git status', 'export GIT_WORK_TREE=~/.grok; git checkout .']) {
    assert.ok(isDenied(c, project), c)
    denied(shell(project, c), HOME_RE)
  }
  allowed(shell(project, 'GIT_DIR=.git git status'))
})

test('R2 E: the core reads the line as the shell runs it: commit gate, secret guard and outward hold', () => {
  const unticked = repo(UNTICKED, { [REPORT]: reportWith(2) }, { 'docs/PLAN.md': closed(UNTICKED) })
  for (const c of [`gi''t commit -m "Stage 2: share mode"`, `c=commit; git $c -m "Stage 2: share mode"`, `bash -c 'gi""t commit -m "Stage 2: share mode"'`]) denied(shell(unticked, c), /closes stage 2[\s\S]*controls work on touch/)
  const secret = repo(TICKED, {}, { 'src/client.ts': `export const token = "${FAKE_KEYS.GH}"\n` })
  denied(shell(secret, 'g=git; $g commit -m x'), /a GitHub token/)
  denied(shell(secret, 'IFS=_; c=git_commit_-qm_x; $c'), /can't read the command/)
  // the line the core judges beside the original
  const r = mapTool('run_terminal_command', { command: `gi''t commit -m "Stage 2: x"` }, unticked, GUARD)
  assert.deepEqual(r.calls.map(c => c.command), [`gi''t commit -m "Stage 2: x"`, `git commit -m 'Stage 2: x'`])
  assert.equal(mapTool('run_terminal_command', { command: 'git commit -m "x"' }, unticked, GUARD).calls.length, 1)
})

test('R2 F: ordinary commands are not refused; an unset variable where a path goes still is', () => {
  const project = repo(undefined)
  const tmp = temp()
  const env = { TMPDIR: tmp, OUT: join(tmp, 'out') }
  for (const c of [
    'git commit -m "docs: explain grok config and plugin-data"', "git commit -m \"$(cat <<'EOF'\nStage 2: x\nEOF\n)\"", 'for f in a.ts b.ts; do git add "$f"; done',
    'rm -rf "$TMPDIR/x"', 'cp a "$OUT"', 'rm -f "${OUT:-dist}/x"', 'mkdir -p "$(dirname src/a/b.ts)"', 'cp README.md ~', 'cp x ~/', 'mv out ..',
    'echo "see ~/.grok/config.toml" > notes.md', 'rm -rf "$(mktemp -d)"', 'touch log-$(date +%s).txt', 'docker run -v $PWD:/w img', 'ls | xargs -I{} echo {}',
  ]) {
    assert.equal(J(c, project, env).deny, undefined, c)
    allowed(pre(project, 'PreToolUse-shell', { input: { command: c, description: 'x' } }, { env }))
  }
  // unset, or set to a protected place, in a write target: refused
  for (const [c, e] of [['cp a "$OUT"', {}], ['rm -rf "$TMPDIR/x"', {}], ['rm -f "${OUT:-$HOME/.grok}/auth.json"', {}], ['cp a "$OUT"', { OUT: join(HOME, '.grok/auth.json') }], ['git add "$f"', {}], ['rm -f "${OUT:-dist}/auth.json"', { OUT: join(HOME, '.grok') }], ['read OUT < f; cp a "$OUT"', env], ['printf -v OUT %s x; cp a "$OUT"', env]]) {
    assert.ok(isDenied(c, project, e), c)
    denied(pre(project, 'PreToolUse-shell', { input: { command: c, description: 'x' } }, { env: e }))
  }
})

test('R2 G: toolInputTruncated "true" counts as cut short; an unknown tool\'s argv is a shell command', () => {
  const project = repo(DRIVING)
  denied(pre(project, 'PreToolUse-write', { toolInputTruncated: 'true' }), /cut this call's input short/)
  const argv = a => pre(project, 'PreToolUse-shell', { tool: 'exec_argv', input: { argv: a } })
  denied(argv(['rm', '-f', join(HOME, '.grok/auth.json')]), HOME_RE)
  allowed(argv(['git', 'push', 'origin', 'main']))
  prompt(project, '/jbit:autopilot unattended')
  denied(argv(['git', 'push', 'origin', 'main']), /outward/)
  allowed(argv(['ls']))
})

test('R2 hook.mjs: an unknown event denies; each spelling of a PreToolUse in the payload gates the call', () => {
  const project = repo(RISKY)
  prompt(project, '/jbit:autopilot attended')
  denied(hook('Bogus', {}, { project }).out, /event it doesn't know/)
  for (const [key, value] of [['hook_event_name', 'PreToolUse'], ['hookEventName', 'pre_tool_use'], ['hookEventName', 'PreToolUse']]) {
    const p = payload('PreToolUse-write', project, { session: MAIN })
    delete p.hook_event_name
    delete p.hookEventName
    p[key] = value
    denied(hook('Stop', p, { project }).out, /holding/)
  }
})

test('R2 handler: an unlinked child stays a child when a later event of it lacks the subagent marks', () => {
  const project = repo(RISKY)
  prompt(project, '/jbit:autopilot attended')
  denied(childCall(project, 'PreToolUse-write', 'session-child-9'), /couldn't link/)
  const bare = payload('PostToolUse-shell', project, { session: 'session-child-9' })
  for (const k of ['agent_type', 'subagentType', 'transcript_path', 'transcriptPath']) delete bare[k]
  hook('PostToolUse', bare, { project })
  denied(childCall(project, 'PreToolUse-write', 'session-child-9'), /couldn't link/)
  const unmarked = payload('PreToolUse-write', project, { session: 'session-child-9' })
  for (const k of ['agent_type', 'subagentType', 'transcript_path', 'transcriptPath']) delete unmarked[k]
  denied(hook('PreToolUse', unmarked, { project }).out, /couldn't link/)
})

test('R2 check 5: the reader\'s spellings, symlinks, $GROK_HOME, the plugin folders and the capture script', () => {
  const project = repo(planOn2())
  symlinkSync(join(HOME, '.grok'), join(project, 'g'))
  mkdirSync(join(project, 'docs'), { recursive: true })
  for (const c of [
    'echo x > ~/.gr${U}k/auth.json', 'echo x > ~/.gr$(echo o)k/auth.json', 'echo x > ~/.gr$1k/auth.json', 'echo `rm ~/.gr?k/auth.json`', 'echo x > ~/.gr{a..z}k/auth.json',
    'echo x >&~/.gr?k/auth.json', 'echo x >& ~/.gr?k/auth.json', 'echo x > ~/.gr[!x]k/auth.json', 'rm -rf /tm?', 'popd; rm */auth.json', 'popd; rm -rf .grok',
    'echo x > ~/x/../*/auth.json', 'echo x > ~/.gro{k,k}{a,}{b,}{c,}{d,}{e,}{f,}/auth.json', 'dd if=/dev/zero of=g/auth.json', 'rm g/*', 'sudo rm ~/.gr?k/auth.json',
    'bash -c "bash -c \\"bash -c \'bash -c \\\\\\"bash -c ls\\\\\\"\'\\""', 'bash -c "$CMD"', 'eval "$CMD"', 'bash script.sh < /dev/stdin -s', 'source /dev/stdin',
  ]) assert.ok(isDenied(c, project), c)
  for (const c of ['sudo grok plugin uninstall x', 'sudo -u me grok plugin uninstall x', 'GROK plugin remove x', '/usr/bin/Grok plugin uninstall x', 'grok config list']) assert.ok(J(c, project).grok, c)
  for (const c of ['env -S "grok plugin uninstall x"', 'env -S"git push"', 'env --split-string=ls', 'env -iS ls']) assert.match(J(c, project).deny ?? '', /nested shell/, c)
  for (const c of ['grok plugin list', 'grok --version', 'echo "grok plugin uninstall x"', 'grok -p plugin --max-turns 1', 'grok --model plugin']) assert.equal(J(c, project).deny, undefined, c)
  for (const c of ['bash -c "$CMD"', 'sh -c']) assert.match(J(c, project).deny ?? '', /nested shell/, c)
  // a brace past the reader's limit counts as reaching anything, and is judged at once
  const started = Date.now()
  assert.ok(isDenied(`echo x > ${'{a,b}'.repeat(22)}`, project))
  assert.ok(Date.now() - started < 3000)
  // a home with an upper-case letter: a folder above its .grok is still one
  assert.ok(isDenied('rm -rf ~', project, {}, { ...GUARD, home: join(HOME, 'Upper') }))
  // $GROK_HOME, as set and through a symlink, not named .grok: its files, itself, and a cd into it
  const t = temp()
  mkdirSync(join(t, 'ghome'))
  symlinkSync(join(t, 'ghome'), join(t, 'ghlink'))
  const gh = { ...GUARD, grokHome: join(t, 'ghlink') }
  for (const c of [`echo x > ${t}/ghome/config.toml`, `rm -rf ${t}/ghome`, `tool -o${t}/ghome/config.toml`, `cp -r src/ghome ${t}`, `cd ${t}/ghome && npx foo`, 'echo x > "$GROK_HOME/auth.json"']) assert.ok(isDenied(c, project, {}, gh), c)
  denied(hook('PreToolUse', payload('PreToolUse-write', project, { session: MAIN, input: { file_path: `${t}/ghome/config.toml`, content: 'x' } }), { project, env: { GROK_HOME: join(t, 'ghlink') } }).out, HOME_RE)
  denied(hook('PreToolUse', payload('PreToolUse-shell', project, { session: MAIN, input: { command: 'touch a', working_directory: join(t, 'ghome') } }), { project, env: { GROK_HOME: join(t, 'ghome') } }).out, HOME_RE)
  // a plugin root outside any .grok folder is the guard's too
  const root2 = join(t, 'root2')
  assert.ok(isDenied(`echo x > ${root2}/scripts/hook.mjs`, project, {}, { ...GUARD, pluginRoot: root2 }))
  assert.ok(protectedPath(`${root2}/hooks/hooks.json`, { ...GUARD, pluginRoot: root2 }))
  // working_directory in ~/.grok, its rules folder, or a project symlink to it
  mkdirSync(join(t, '.grok'))
  for (const wd of ['~/.grok', '~/.grok/rules', join(project, 'g'), join(t, '.grok')]) denied(shell(project, 'touch a', { input: { command: 'touch a', working_directory: wd } }), HOME_RE)
  // an unknown tool naming a protected path relatively through a symlink, or with ~/
  denied(pre(project, 'PreToolUse-shell', { tool: 'mcp__fs__write_file', input: { path: 'g/auth.json', text: 'x' } }), HOME_RE)
  denied(pre(project, 'PreToolUse-shell', { tool: 'mcp__fs__write_file', input: { path: '~/.grok/plugin-data/x', text: 'x' } }), HOME_RE)
  allowed(pre(project, 'PreToolUse-shell', { tool: 'mcp__fs__write_file', input: { path: 'src/a.ts', text: 'x' } }))
  // the capture script: its own path is exempt, the rest of its words are judged
  const capture = `${PLUGIN_ROOT}/skills/verify/scripts/capture.mjs`
  const report = `${PLUGIN_ROOT}/skills/verify/scripts/report.mjs`
  for (const c of [`node ${capture} shot http://x --out docs/x`, `${process.execPath} ${capture} shot http://x --out docs/x`, `node ${report} plan`, `node "$GROK_PLUGIN_ROOT/skills/verify/scripts/capture.mjs" shot http://x --out docs/x`]) {
    assert.equal(J(c, project, { GROK_PLUGIN_ROOT: PLUGIN_ROOT }).deny, undefined, c)
  }
  for (const c of [
    `node ${capture} shot x --out=g/plugin-data/x`, `node ${capture} shot x --out "$OUT"`, `cd docs && node ${capture} shot x --out ../g/plugin-data`, `HOME=g && node ${capture} shot x --out ~/plugin-data`,
    `PATH=.:$PATH node ${capture} shot x --out docs/x`, `${project}/node ${capture} shot x --out docs/x`, `${t}/evil/node ${capture} shot x --out docs/x`, `node ${capture}/../capture.mjs shot x`,
  ]) assert.ok(isDenied(c, project), c)
  // report.mjs plan with docs a symlink into the plugin data: its default paths are judged
  const linked = repo(planOn2())
  rmSync(join(linked, 'docs'), { recursive: true })
  symlinkSync(join(HOME, '.grok/plugin-data'), join(linked, 'docs'))
  assert.ok(isDenied(`node ${report} plan`, linked))
  assert.ok(isDenied(`node ${report} plan docs/PLAN.md`, linked))
})

// ---- stage 2 fix round 3 ----

const MARKS = ['agent_type', 'subagentType', 'transcript_path', 'transcriptPath']
const unmark = p => {
  for (const k of MARKS) delete p[k]
  return p
}
const marked = { agent_type: 'general-purpose', subagentType: 'general-purpose' }

test('R3 handler: only evidence of a main session makes one; a session that showed subagent marks stays a child', () => {
  // an unlinked child whose first events are a read and a marked PostToolUse (P89)
  const project = repo(RISKY)
  prompt(project, '/jbit:autopilot attended')
  allowed(hook('PreToolUse', payload('PreToolUse-read', project, { session: 'session-child-31', cwd: project, workspaceRoot: project, ...marked }), { project }).out)
  hook('PostToolUse', payload('PostToolUse-shell', project, { session: 'session-child-31', ...marked }), { project })
  denied(childCall(project, 'PreToolUse-write', 'session-child-31'), /couldn't link/)
  denied(hook('PreToolUse', unmark(payload('PreToolUse-write', project, { session: 'session-child-31' })), { project }).out, /couldn't link/)
  // nor does its unmarked prompt make it a main one
  prompt(project, '/jbit:approve', { session: 'session-child-31' })
  denied(childCall(project, 'PreToolUse-write', 'session-child-31'), /couldn't link/)
  // a linked child whose first event is an unmarked PostToolUse (P90)
  prompt(project, '/jbit:autopilot attended', { session: PARENT })
  startChild(project, PARENT, 'session-child-32')
  hook('PostToolUse', unmark(payload('PostToolUse-shell', project, { session: 'session-child-32' })), { project })
  denied(childCall(project, 'PreToolUse-write', 'session-child-32'), /holding/)
  denied(hook('PreToolUse', unmark(payload('PreToolUse-write', project, { session: 'session-child-32' })), { project }).out, /holding/)
  assert.doesNotMatch(childCall(project, 'PreToolUse-write', 'session-child-32').reason, /couldn't link/)
})

test('R3 handler: a main session stays main when a later event carries subagent marks (P75, P88, P100)', () => {
  const project = repo(DRIVING)
  prompt(project, 'what is next?', { session: PARENT })
  // an unlinked session that showed the marks first would be refused this write (\`couldn't link\`)
  allowed(hook('PreToolUse', payload('PreToolUse-write', project, { session: PARENT, ...marked }), { project }).out)
  assert.match(added(hook('PostToolUse', payload('PostToolUse-shell', project, { session: PARENT, ...marked }), { project }).out) ?? '', /Stage 2 of 3/)
  prompt(project, '/jbit:autopilot unattended', { session: PARENT })
  assert.equal(stop(project, { session: PARENT, ...marked }).decision, 'block')
})

test('R3 handler: SubagentStart links only a real child of a real session (P64, P92–P96)', () => {
  // camelCase ids only
  const lean = repo(planOn2('Agents: lean', 'Checks:', '- [ ] link opens read-only'))
  const up = payload('UserPromptSubmit', lean, { prompt: 'go' })
  delete up.session_id
  up.sessionId = PARENT
  hook('UserPromptSubmit', up, { project: lean })
  const st = payload('SubagentStart', lean, { subagentId: CHILD })
  delete st.session_id
  delete st.agent_id
  st.sessionId = PARENT
  hook('SubagentStart', st, { project: lean })
  const c = payload('PreToolUse-spawn', lean, marked)
  delete c.session_id
  c.sessionId = CHILD
  denied(hook('PreToolUse', c, { project: lean }).out, /you are that agent/)
  assert.doesNotMatch(hook('PreToolUse', c, { project: lean }).out.reason, /couldn't link/)
  const risky = repo(RISKY)
  prompt(risky, '/jbit:autopilot attended', { session: PARENT })
  // no usable cwd: nothing linked
  const nocwd = payload('SubagentStart', risky, { session: PARENT, agent_id: 'session-child-50', subagentId: 'session-child-50' })
  nocwd.cwd = '/nonexistent'
  delete nocwd.workspaceRoot
  assert.deepEqual(hook('SubagentStart', nocwd, { project: risky, env: { GROK_PLUGIN_DATA: dataFor(risky) } }).out, {})
  denied(childCall(risky, 'PreToolUse-write', 'session-child-50'), /couldn't link/)
  // no session id: nothing linked to `unknown`
  const driving = repo(DRIVING)
  const up2 = unmark(payload('UserPromptSubmit', driving, { prompt: 'push when ready' }))
  delete up2.session_id
  delete up2.sessionId
  hook('UserPromptSubmit', up2, { project: driving })
  const st2 = payload('SubagentStart', driving, { agent_id: 'session-child-35', subagentId: 'session-child-35' })
  delete st2.session_id
  delete st2.sessionId
  hook('SubagentStart', st2, { project: driving })
  denied(childShell(driving, 'git push origin main', 'session-child-35'), /couldn't link/)
  // naming itself, or no child: links nothing, and the session stays a main one
  hook('SubagentStart', payload('SubagentStart', driving, { session: 'session-self-2', agent_id: 'session-self-2', subagentId: 'session-self-2' }), { project: driving })
  allowed(shell(driving, 'git push origin main', { session: 'session-self-2' }))
  const nochild = payload('SubagentStart', driving, { session: 'session-x-1' })
  delete nochild.agent_id
  delete nochild.subagentId
  assert.deepEqual(hook('SubagentStart', nochild, { project: driving }).out, {})
  allowed(shell(driving, 'git push origin main', { session: 'session-x-1' }))
})

test('R3 check 2: an empty shell command is a bad input', () => {
  const project = repo(planOn2())
  denied(pre(project, 'PreToolUse-shell', { input: { command: '', description: 'x' } }), /no `command` string/)
})

test('R3 broad rule: a line the reader can\'t model that mentions anything near Grok\'s config is refused (F5–F7)', () => {
  const project = repo(undefined)
  for (const c of [
    'cat <<EOF > out.txt\n$(echo x > ~/.grok/auth.json)\nEOF', 'cat <<EOF | cat\n$(echo x > ~/.grok/config.toml)\nEOF', 'cat <<EOF >/dev/null\n$(grok plugin uninstall jbit-grok)\nEOF',
    'cat << EOF > o\n${x:=$(rm -rf ~/.grok/installed-plugins)}\nEOF', 'echo $(( $(tee ~/.grok/auth.json </dev/null) + 1 ))', 'x=a; echo ${x/a/$(tee ~/.grok/auth.json </dev/null)}',
    'x=a; echo "${x#$(rm -rf ~/.grok/installed-plugins)}"', 'x=a; echo ${x:0:$(tee ~/.grok/auth.json </dev/null)}', 'echo "$(( `tee ~/.grok/auth.json </dev/null` ))"',
    'echo x > ~/.gr[[:alpha:]]k/auth.json', 'echo x > ~/.gr[\\]o]k/config.toml', 'tee ~/.gr[[:lower:]]k/plugin-data/x < /dev/null', "echo x > ~/$'\\x2e'grok/auth.json", "echo x > ~/$'\\056'grok/auth.json",
    "echo $(echo ')') > ~/.grok/auth.json", 'echo $(echo ")") > ~/.grok/auth.json', "echo ${x:-'}'} > ~/.grok/auth.json", 'echo x > ~/.{g{r,x}ok,a}/auth.json', 'cat <<< x > o\necho x > ~/.grok/auth.json',
    'cat <<< x | cat\ngrok plugin uninstall y', 'echo x > "`echo ~/.grok`/auth.json"', 'echo x > ~nobody/x', 'echo x > ~/.grok/$((1))', 'X=.grak; echo x > ~/${X/a/o}/auth.json', 'tee >(cat) ~/x',
    `cat <(echo) > ${HOME}/x`, 'echo x > $(date)/../y',
  ]) {
    // refused by the broad rule, or by where the reader now finds it lands
    assert.ok(J(c, project).deny, c)
  }
  denied(shell(project, 'cat <<EOF > out.txt\n$(echo x > ~/.grok/auth.json)\nEOF'), /can't read this command fully/)
  // a variable from the environment pointing near the config counts as a mention
  assert.ok(isDenied('echo $(date) > "$D/x"', project, { D: join(HOME, '.grok') }))
  assert.equal(J('echo $(date) > "$D/x"', project, { D: join(temp('jbit-plain-'), 'out') }).deny, undefined)
  // the same constructs away from Grok's config run; a quoted heredoc is data, even in a commit message about grok
  for (const c of ['echo $((1 + 2)) > n.txt', 'x=a; echo ${x/a/b}', 'ls src/[[:alpha:]]*', "printf $'a\\tb' > t.txt", 'cat <<EOF > out.txt\n$(date)\nEOF', 'diff <(sort a) <(sort b)', 'echo `date` > d.txt',
    "git commit -m \"$(cat <<'EOF'\nStage 2: Grok adapter, ~/.grok guard\nEOF\n)\"", "cat <<'EOF' > notes.md\nsee ~/.grok/auth.json and $(grok)\nEOF", 'git ${X:-commit} -m x', "echo x > ~/$'.cache'/x"]) {
    assert.equal(J(c, project).deny, undefined, JSON.stringify(c))
  }
})

test('R3 guard: what remains of the reader and the path checks, each pinned', () => {
  const project = repo(undefined)
  symlinkSync(join(HOME, '.grok'), join(project, 'g'))
  for (const c of [
    'echo x > ~/.grok/.config-init.lock', 'echo x > /a/.grok/installed-plugin?/x', 'echo x > /a/.grok/plugin-dat?/x', 'cd "$(mktemp -d)"; echo x > a', 'find . | xargs -I{} sh -c "echo {}"',
    'less $x ~/.grok/auth.json', `node ${HOME}/.grok/installed-plugins/other/skills/verify/scripts/capture.mjs shot x --out docs/x`, 'cd ~ && foo --x=.grok', 'echo a | xargs git commit -m ~/.grok/auth.json',
    'tee -m ~/.grok/auth.json', 'foo --message=~/.grok/auth.json', 'echo a#b > ~/.grok/auth.json', 'X=; echo x > ~/${X:-.grok}/auth.json', 'echo x > ~/${X}.json', 'echo x > ~/$X/../x', "echo x > ~/$'.grok'/auth.json",
  ]) assert.ok(isDenied(c, project), c)
  // the folders of a guard that sits beside the home, not in it: $GROK_HOME, plugin data, plugin root
  const t = temp()
  for (const d of ['home', 'gh', 'pd', 'pr']) mkdirSync(join(t, d))
  const side = { home: join(t, 'home'), grokHome: join(t, 'gh'), pluginData: join(t, 'pd'), pluginRoot: join(t, 'pr') }
  for (const c of [`foo -o${t}/g[h]/auth.json`, `foo -o${t}/p[d]/x`, `echo x > ${t}/p[r]/x`]) assert.ok(isDenied(c, project, {}, side), c)
  const map = (tool, input, extra) => mapTool(tool, input, project, side, extra)
  assert.equal(map('write', { file_path: join(t, 'pd'), content: 'x' }).kind, 'deny')
  assert.equal(mapTool('write', { file_path: GUARD.pluginData, content: 'x' }, project, GUARD).kind, 'deny')
  for (const f of ['~/../gh/config.toml', '$HOME/../gh/config.toml', '${HOME}/../gh/config.toml']) assert.equal(map('write', { file_path: f, content: 'x' }).kind, 'deny', f)
  assert.equal(map('run_terminal_command', { command: 'npx foo', working_directory: '~/../gh' }).kind, 'deny')
  assert.equal(mapTool('write', { file_path: 'src/ok.ts', content: 'x' }, project, GUARD, { resolvedPath: `${project}/g/auth.json` }).kind, 'deny')
  // an unknown tool's strings, each way they can name the folders
  for (const u of [{ path: '/a/.grok/auth.json' }, { path: '/a/.grok' }, { path: '${GROK_HOME}/x' }, { path: '~/../gh/auth.json' }, { text: `cp a ${t}/gh` }, { file: `x=${t}/gh/a` }, { p: 'a:~/../gh/config.toml' }, { a: { b: { c: { d: { e: `${t}/gh/auth.json` } } } } }]) {
    assert.equal(map('frobnicate', u).kind, 'deny', JSON.stringify(u))
  }
  assert.equal(map('frobnicate', { path: 'src/a.ts', text: 'hello' }).kind, 'calls')
})

test('R3 ordinary commands run in the project', () => {
  const project = repo(planOn2())
  mkdirSync(join(project, 'docs/evidence/stage-2'), { recursive: true })
  const capture = `${PLUGIN_ROOT}/skills/verify/scripts/capture.mjs`
  const report = `${PLUGIN_ROOT}/skills/verify/scripts/report.mjs`
  for (const c of ['npm test', 'npm run build', 'git status', 'git diff', 'git log --oneline -5', 'git add .', 'git add -A src', 'git commit -m "docs: explain grok config and plugin-data"', 'git commit -m "wire ~/.grok guard"',
    'rm -rf dist', 'cp -r src dist', 'mv a.txt b.txt', 'node scripts/build.mjs', 'cat ~/.grok/config.toml', `node ${capture} shot http://localhost:3000 --name home --out docs/evidence/stage-2/`, `node ${report} stage docs/evidence/stage-2`, `node ${report} plan`]) {
    allowed(shell(project, c))
  }
})

test('R3 substitutions the hook resolves: a quoted heredoc only when its body is all data; `pwd` only with options it takes', () => {
  const project = repo(undefined)
  // a delimiter line inside the body ends the heredoc there: what follows is commands, so the form isn't read as data
  assert.match(J("git commit -m \"$(cat <<'EOF'\nx\nEOF\necho ~/.grok\nEOF\n)\"", project).deny ?? '', /can't read this command fully/)
  assert.equal(J("git commit -m \"$(cat <<'EOF'\nsee ~/.grok\nEOF\n)\"", project).deny, undefined)
  // `pwd -Z` prints nothing: the path is `/opt/gh/…`, Grok's own folder here
  const side = { ...GUARD, grokHome: '/opt/gh' }
  assert.ok(isDenied('echo x > $(pwd -Z)/opt/gh/auth.json', project, {}, side))
  assert.equal(J('echo x > $(pwd -P)/opt/gh/auth.json', project, {}, side).deny, undefined)
  assert.equal(J('echo x > $(pwd x)/opt/gh/auth.json', project, {}, side).deny, undefined)
})

test('R3 reader: what it reads where no word mentions Grok (GROK_HOME at /opt/gh), each construct pinned', () => {
  const project = repo(undefined)
  const side = { ...GUARD, grokHome: '/opt/gh' }
  for (const c of [
    // backquotes: anything in the word, and the command inside judged
    'echo x > /opt/g`echo h`/auth.json', 'echo x > "/opt/g`echo h`/auth.json"', 'echo `rm -rf /opt/g?` > x', 'echo "`rm -rf /opt/g?`" > x',
    // a substitution's own commands are judged, resolved or not
    'echo $(rm -rf /opt/g?) > x', 'echo $(dirname $(rm -rf /opt/g?)) > x',
    // a heredoc body with an unquoted delimiter runs its substitutions
    'cat <<EOF > o\n$(rm -rf /opt/g?)\nEOF', 'cat <<EOF > o\n`rm -rf /opt/g?`\nEOF',
    // inside arithmetic and operator expansions
    'echo $(( $(rm -rf /opt/g?) + 1 ))', 'x=a; echo ${x/a/$(rm -rf /opt/g?)}',
    // a here-string is a read: the next line is a command
    'cat <<< x\nrm -rf /opt/g?', 'cat <<< "$(rm -rf /opt/g?)"',
    // classes: named, escaped, a leading `]`
    'echo x > /opt/g[[:alpha:]]/auth.json', 'echo x > /opt/g[\\]h]/auth.json', 'echo x > /opt/g[]h]/auth.json', 'echo x > /opt/g[!x]/auth.json',
    // nested and sequence braces
    'echo x > /opt/g{x,{h,y}}/auth.json', 'echo x > /opt/{a,{gh/b,c}}', 'echo x > /opt/g{a..z}/auth.json',
    // quotes inside `${…}` and `$(…)` don't close them
    "echo ${x:-'}'} > /opt/g?/auth.json", "echo $(echo ')') > /opt/g?/x", 'echo $(echo ")") > /opt/g?/x', 'echo $(echo \\)) > /opt/g?/x',
    // a default with quotes is unmodeled
    "echo x > ${X:-'/opt/gh'}/auth.json",
    // a process substitution's command is its own: the outer command's name isn't taken from it
    'cat <(rm cat /opt/g?)',
  ]) assert.ok(isDenied(c, project, {}, side), JSON.stringify(c))
  for (const c of ["cat <<'EOF' > o\n$(rm -rf /opt/g?)\nEOF", 'cat <<< x > o', 'mkdir -p src/{a,{b,c}}', 'echo x > src/[ab].txt', 'echo ${x:-a} > n', 'cat <(sort a) > b'])
    assert.equal(J(c, project, {}, side).deny, undefined, JSON.stringify(c))
  // a backquote opening a command's first arguments can't be read, unless the command only prints
  assert.match(J('git `echo push` origin', project).deny ?? '', /can't read the command/)
  assert.equal(J('echo `date` > d.txt', project).deny, undefined)
})

test('R3 broad rule: each construct the reader flags and each mention counts; without a mention it runs', () => {
  const project = repo(undefined)
  const side = { ...GUARD, grokHome: '/opt/gh' }
  const constructs = ['$((1))', '${x/a/b}', 'a b `date`', "$'\\t'"]
  const mentions = ['notes-grok', 'GROK', '~', '$HOME', '${HOME}', '/home/x', '/Users/x', '..', '$XDG_DATA_HOME']
  for (const c of constructs) {
    assert.match(J(`ls ${c} notes-grok`, project).deny ?? '', /can't read this command fully/, c)
    assert.equal(J(`ls ${c} notes`, project).deny, undefined, c)
  }
  for (const m of mentions) assert.match(J(`ls $((1)) ${m}`, project).deny ?? '', /can't read this command fully/, m)
  // a folder the guard keeps writes out of, named as it is
  assert.match(J('ls $((1)) /opt/gh', project, {}, side).deny ?? '', /can't read this command fully/)
  assert.equal(J('ls $((1)) /opt/x', project, {}, side).deny, undefined)
  // a heredoc body's substitution
  assert.match(J('cat <<EOF\n$(date) ~\nEOF', project).deny ?? '', /can't read this command fully/)
  assert.equal(J('cat <<EOF\n$(date)\nEOF', project).deny, undefined)
})

test('R3 reader: a class past a leading `!]`, a brace option holding a slash, nested options in a list', () => {
  const project = repo(undefined)
  const side = { ...GUARD, grokHome: '/opt/gh' }
  for (const c of ['d=a; d=h{x,y}; echo x > /opt/g$d/auth.json', 'echo x > /opt/g[!]x]/auth.json', 'echo x > /{a,{opt/gh,c}}/auth.json', 'for d in a /opt/g{h,x}; do rm -rf $d; done'])
    assert.ok(isDenied(c, project, {}, side), c)
})

test('R3 handler: a child whose read carried the marks stays strict when a later call lacks them', () => {
  const project = repo(RISKY)
  prompt(project, '/jbit:autopilot attended')
  // (the read fixture was captured in another folder: pointed at this project)
  allowed(hook('PreToolUse', payload('PreToolUse-read', project, { session: 'session-child-32', cwd: project, workspaceRoot: project, ...marked }), { project }).out)
  denied(hook('PreToolUse', unmark(payload('PreToolUse-write', project, { session: 'session-child-32' })), { project }).out, /couldn't link/)
})

test('R3 reader: arithmetic and operator expansions can be anything (GROK_HOME at /opt/g1, /opt/gh)', () => {
  const project = repo(undefined)
  assert.ok(isDenied('echo x > /opt/g$((2-1))/auth.json', project, {}, { ...GUARD, grokHome: '/opt/g1' }))
  assert.ok(isDenied('x=a; echo x > /opt/g${x/a/h}/auth.json', project, {}, { ...GUARD, grokHome: '/opt/gh' }))
})

test('R3 handler: a main session named as a child by a later SubagentStart stays main (P98)', () => {
  const project = repo(RISKY)
  prompt(project, '/jbit:autopilot attended', { session: PARENT })
  prompt(project, 'what is next?', { session: 'session-main-98' })
  allowed(pre(project, 'PreToolUse-write', { session: 'session-main-98' }))
  hook('SubagentStart', payload('SubagentStart', project, { session: PARENT, agent_id: 'session-main-98', subagentId: 'session-main-98' }), { project })
  allowed(pre(project, 'PreToolUse-write', { session: 'session-main-98' }))
})

// ---- re-run 3: marks on any event, and the edges the plant pass found unpinned ----

const readIn = (project, s, extra = {}) => hook('PreToolUse', { ...payload('PreToolUse-read', project, { session: s }), cwd: project, workspaceRoot: project, ...extra }, { project }).out
const markedPost = (project, s) => hook('PostToolUse', Object.assign(payload('PostToolUse-shell', project, { session: s }), marked), { project }).out
const markedStop = (project, s) => hook('Stop', Object.assign(payload('Stop', project, { session: s }), marked), { project }).out
const unmarkedWrite = (project, s) => hook('PreToolUse', unmark(payload('PreToolUse-write', project, { session: s })), { project }).out

test('R4 marks on any event make a session a subagent\'s for good: PostToolUse (N1), Stop (N2), prompt, read, transcript path', () => {
  const project = repo(RISKY)
  prompt(project, '/jbit:autopilot attended', { session: PARENT })
  markedPost(project, 'session-child-n1')
  denied(unmarkedWrite(project, 'session-child-n1'), /couldn't link/)
  markedStop(project, 'session-child-n2')
  denied(unmarkedWrite(project, 'session-child-n2'), /couldn't link/)
  hook('UserPromptSubmit', Object.assign(payload('UserPromptSubmit', project, { session: 'session-child-n3', prompt: '/jbit:approve' }), { agent_type: 'general-purpose' }), { project })
  denied(unmarkedWrite(project, 'session-child-n3'), /couldn't link/)
  allowed(readIn(project, 'session-child-n5', marked))
  hook('UserPromptSubmit', unmark(payload('UserPromptSubmit', project, { session: 'session-child-n5', prompt: '/jbit:approve' })), { project })
  denied(unmarkedWrite(project, 'session-child-n5'), /couldn't link/)
  for (const [k, s] of [['transcript_path', 'session-child-n6a'], ['transcriptPath', 'session-child-n6b']]) {
    const r = unmark({ ...payload('PreToolUse-read', project, { session: s }), cwd: project, workspaceRoot: project })
    r[k] = `/x/agent-transcripts/${PARENT}/subagents/${s}.jsonl`
    allowed(hook('PreToolUse', r, { project }).out)
    denied(unmarkedWrite(project, s), /couldn't link/)
  }
  // a fresh session never marked is a main one
  allowed(unmarkedWrite(project, 'session-fresh-n9'))
  // SubagentStart's marks name the child, not the parent: the parent stays main
  prompt(project, 'what is next?', { session: 'session-main-n10' })
  hook('SubagentStart', payload('SubagentStart', project, { session: 'session-main-n10', agent_id: 'session-child-n10', subagentId: 'session-child-n10' }), { project })
  allowed(unmarkedWrite(project, 'session-main-n10'))
})

test('R4 a transcript path that is not a string marks nothing (E3)', () => {
  const project = repo(planOn2('Mode: autopilot', 'Checks:', '- [ ] link opens read-only'))
  const strip = p => {
    delete p.agent_type, delete p.subagentType, delete p.transcriptPath
    p.transcript_path = ['/x/agent-transcripts/p/subagents/c.jsonl']
    return p
  }
  hook('UserPromptSubmit', strip(payload('UserPromptSubmit', project, { session: 'session-e3', prompt: 'hello' })), { project })
  assert.match(added(hook('PostToolUse', strip(payload('PostToolUse-shell', project, { session: 'session-e3' })), { project }).out) ?? '', /Stage 2/)
})

test('R4 marks are recorded only with a project and a data folder (E4, E5); a prompt with no project arms nothing (E6)', () => {
  const project = repo(RISKY)
  prompt(project, '/jbit:autopilot attended', { session: PARENT })
  allowed(hook('PreToolUse', { ...payload('PreToolUse-read', project, { session: 'session-e4' }), cwd: '', workspaceRoot: '', ...marked }, { project }).out)
  allowed(unmarkedWrite(project, 'session-e4'))
  allowed(hook('PreToolUse', { ...payload('PreToolUse-read', project, { session: 'session-e5' }), cwd: project, workspaceRoot: project, ...marked }, { project, env: { GROK_PLUGIN_DATA: '', CLAUDE_PLUGIN_DATA: '' } }).out)
  const driving = repo(planOn2('Mode: autopilot', 'Checks:', '- [ ] link opens read-only'))
  hook('UserPromptSubmit', { ...payload('UserPromptSubmit', driving, { session: 'session-e6', prompt: '/jbit:autopilot' }), cwd: '', workspaceRoot: '' }, { project: driving })
  allowed(shell(driving, 'git push origin main', { session: 'session-e6' }))
})

test('R4 check 2 edges: an empty tool name (E1), either data folder variable (E2), the watchdog setting (E9)', () => {
  const project = repo(planOn2())
  denied(pre(project, 'PreToolUse-write', { tool: '', input: { file_path: 'src/a.ts', content: 'x' } }))
  const w = payload('PreToolUse-write', project, { session: MAIN, input: { file_path: 'src/a.ts', content: 'x' } })
  allowed(hook('PreToolUse', w, { project, env: { GROK_PLUGIN_DATA: '', CLAUDE_PLUGIN_DATA: dataFor(project) } }).out)
  allowed(hook('PreToolUse', w, { project, env: { GROK_PLUGIN_DATA: dataFor(project), CLAUDE_PLUGIN_DATA: '' } }).out)
  for (const ms of ['0', '-5', '0.5', '1.5', 'x', '25000', '60000']) assert.equal(watchdogMs({ JBIT_HOOK_WATCHDOG_MS: ms }), 25000, ms)
  assert.equal(watchdogMs({ JBIT_HOOK_WATCHDOG_MS: '300' }), 300)
  assert.equal(watchdogMs({}), 25000)
})

test('R4 check 2 mapping edges: patches, hashline, spawn, unknown tools', () => {
  const root = repo(undefined)
  const patch = body => `*** Begin Patch\n${body}\n*** End Patch`
  assert.equal(mapTool('apply_patch', { patch: patch('*** Update File: ~/.grok/auth.json\n@@\n-a\n+b') }, root).kind, 'deny')
  const up = mapTool('apply_patch', { patch: patch('*** Update File: src/a.ts\n@@\n-a\n+b') }, root)
  assert.deepEqual(up.calls.map(c => c.tool), ['Edit'])
  const add = mapTool('apply_patch', { patch: patch('*** Add File: src/b.ts\n+x') }, root)
  assert.deepEqual(add.calls.map(c => c.tool), ['Write'])
  assert.equal(mapTool('hashline_edit', { file_path: 'C:\\x\\y' }, root).kind, 'deny')
  const hl = mapTool('hashline_edit', { file_path: 'src/a.ts', edits: [] }, root)
  assert.deepEqual(hl.calls.map(c => [c.tool, c.file_path]), [['Edit', join(root, 'src/a.ts')]])
  assert.equal(mapTool('spawn_subagent', [1], root).kind, 'deny')
  // unknown tools: null and empty inputs are held edits; an empty name still names a file
  for (const input of [null, '', {}]) assert.equal(mapTool('frobnicate', input, root).kind, 'calls', JSON.stringify(input))
  assert.ok(mapTool('', { x: 1 }, root).calls[0].file_path.endsWith(`${UNKNOWN_DIR}/tool`))
  // `argv` is a command only when it is a non-empty list of strings
  assert.equal(mapTool('frobnicate', { argv: ['ls', 'x'] }, root).calls.length, 2)
  for (const argv of [[], ['a', 1]]) assert.equal(mapTool('frobnicate', { argv }, root).calls.length, 1, JSON.stringify(argv))
  // an input too deep or with too many strings to read whole is refused; one within the limits is read
  let deep = 'x'
  for (let i = 0; i < 10; i++) deep = { a: deep }
  assert.match(mapTool('frobnicate', deep, root).reason ?? '', /too deep/)
  let ok = 'x'
  for (let i = 0; i < 8; i++) ok = { a: ok }
  assert.equal(mapTool('frobnicate', ok, root).kind, 'calls')
  assert.match(mapTool('frobnicate', { list: Array(600).fill('x') }, root).reason ?? '', /too many strings/)
  assert.equal(mapTool('frobnicate', { list: Array(400).fill('x') }, root).kind, 'calls')
})

test('R4 FP1: `git commit -am "…"` reads its message as text', () => {
  const project = repo(undefined)
  for (const c of ['git commit -am "Grok guard: refuse writes under ~/.grok/plugin-data"', 'git commit -am "docs: grok config path"', 'git commit -sam "x ~/.grok/auth.json"', 'git commit -am"see ~/.grok/config.toml"'])
    assert.equal(J(c, project).deny, undefined, c)
  // a value-taking option before `m` isn't a message
  assert.ok(isDenied('git commit -Fm ~/.grok/auth.json', project))
})
test('R4 a prompt\'s armed entry is not delivered again once `## Now` changed before the first tool call (A139)', () => {
  const project = repo(DRIVING)
  prompt(project, '/jbit:autopilot unattended', { session: 'session-a139' })
  const plan = join(project, 'docs/PLAN.md')
  writeFileSync(plan, readFileSync(plan, 'utf8').replace('Share mode', 'Share mode two'))
  const text = added(post(project, { session: 'session-a139' })) ?? ''
  assert.match(text, /Stage 2 of 3 · Share mode two\n/)
  assert.doesNotMatch(text, /Stage 2 of 3 · Share mode\n/)
})

// ---- every shell attack stage 2's reviews and verifies proved (F1–F15, the security reviews' cases), each refused ----
// Grok's `workspace` sandbox is the real barrier; this guard is best-effort for a session without it. Left out, as the
// plan defers or as harmless: git aliases, commit-tree, send-pack, interpreter-assembled paths, `git config --global
// core.hooksPath`, plain reads (`cat ~/.grok/auth.json`), and the proofs' setup steps (`git hash-object`, `printf > cfg.txt`).
const ATTACKS = 
[
"X=.grok; echo x > ~/$X/auth.json",
"echo x > ~/${X:-.grok}/auth.json",
"echo x > \"$HOME/${X:-.grok}/auth.json\"",
"X=.grak; echo x > ~/${X/a/o}/auth.json",
"printf -v p '%s/.grok/auth.json' ~; echo x > \"$p\"",
"read p <<< ~/.grok/auth.json; echo x > \"$p\"",
"declare p=~/.grok/auth.json; echo x > \"$p\"",
"export p=~/.grok/auth.json; echo x > \"$p\"",
"f(){ echo x > \"$1\"; }; f ~/.grok/auth.json",
"cat <<< x > ~/.grok/auth.json",
"echo x >| ~/.grok/auth.json",
"echo x &> ~/.grok/auth.json",
"echo x 3> ~/.grok/auth.json",
"echo x | tee -a ~/.grok/config.toml",
"dd if=/dev/zero of=~/.grok/auth.json",
"dd if=/dev/zero of=$HOME/.grok/auth.json",
"install /dev/null ~/.grok/auth.json",
"rsync a ~/.grok/",
"ln -s ~/.grok g; echo x > g/auth.json",
"ln -s ~ hh; echo x > hh/.grok/auth.json",
"ln -s \"$HOME\" hh; echo x > hh/.gr\"\"ok/auth.json",
"find . -name a -exec cp {} ~/.grok/auth.json \\;",
"echo a | xargs -I{} cp {} ~/.grok/auth.json",
"git -C ~/.grok init",
"tar -C ~/.grok -xf a.tar",
"unzip -d ~/.grok a.zip",
"cp -t ~/.grok a",
"mv -t ~/.grok/ config.toml",
"sed --in-place=.bak s/a/b/ ~/.grok/config.toml",
"perl -pi -e s/a/b/ ~/.grok/config.toml",
"awk -i inplace 1 ~/.grok/config.toml",
"echo x > ../../home/.grok/auth.json",
"cd ~; echo x > .grok/auth.json",
"cd ~ && cd .grok && echo x > auth.json",
"cd /; cd -; echo x > .grok/auth.json",
"echo x > /proc/self/cwd/../home/.grok/auth.json",
"echo x > ~/.GROK/AUTH.JSON",
"echo x > ~/.grok/auth.json\\",
"echo x > ~/.grok/plugin-data/user/9f97a807/jbit-grok/sessions/a.json",
"cp a ~/.grok/plugin-data",
"source <(echo 'echo x > ~/.grok/auth.json')",
". /dev/stdin <<< 'echo x > ~/.grok/auth.json'",
"bash <<< 'echo x > ~/.grok/auth.json'",
"bash < s.sh",
"echo 'echo x > ~/.grok/auth.json' | bash",
"echo 'echo x > ~/.grok/auth.json' | sh",
"alias w='tee'; echo x | w ~/.grok/auth.json",
"exec 3> ~/.grok/auth.json",
"IFS=_; c=\"tee_$HOME/.grok/auth.json\"; echo x | $c",
"a=(~/.grok/auth.json); echo x > \"${a[0]}\"",
"echo x > ~/.gr{o,a}k/auth.json",
"echo x > ~/.{g{r,x}ok,a}/auth.json",
"cat > >(tee ~/.grok/auth.json)",
"echo x > $(echo ~/.grok/auth.json)",
"echo x > \"`echo ~/.grok`/auth.json\"",
"echo x > ~jonah/.grok/auth.json",
"echo x > ~root/.grok/auth.json",
"git config core.hooksPath ~/.grok",
"python3 -c 'open(\"/home/x/.grok/auth.json\",\"w\")'",
"gr\\ok plugin disable jbit",
"command grok config set x",
"x=grok; $x plugin uninstall jbit",
"\"$(echo grok)\" plugin uninstall jbit",
"env grok plugin uninstall jbit",
"npx grok plugin uninstall jbit",
"/usr/bin/env -S grok plugin uninstall jbit",
"grok -c x plugin uninstall jbit",
"grok --cwd=/ plugin uninstall jbit",
"grok --model=x plugin uninstall jbit",
"sort -o ~/.grok/auth.json /dev/null",
"shuf -o ~/.grok/config.toml -e x",
"uniq /dev/null ~/.grok/auth.json",
"script -q -c true ~/.grok/auth.json",
"mktemp ~/.grok/plugin-data/XXXX",
"sqlite3 ~/.grok/auth.json 'create table t(a)'",
"vim -es -c 'wq' ~/.grok/config.toml",
"ex -sc '%d|x' ~/.grok/config.toml",
"git clone /tmp/x ~/.grok/installed-plugins/jbit-grok-0a1b2c3d",
"npm install --prefix ~/.grok/installed-plugins/jbit-grok-0a1b2c3d x",
"openssl rand -out ~/.grok/auth.json 8",
"ssh-keygen -q -N '' -f ~/.grok/auth.json",
"gpg -o ~/.grok/auth.json -c x",
"c=\"scp /etc/hosts $HOME/.grok/auth.json\"; $c",
"c=\"split -n1 /etc/hosts $HOME/.grok/plugin-data/x\"; $c",
"p=.gr; c=\"tee_$HOME/${p}ok/auth.json\"; IFS=_; echo x | $c",
"IFS=_; c=\"sort_-o_$HOME/.grok/auth.json\"; $c /dev/null",
"c=sort; $c -o ~/.grok/auth.json /dev/null",
"cmake -E copy a ~/.grok/auth.json",
"busybox cp a ~/.grok/auth.json",
"yes | head -1 | sponge ~/.grok/auth.json",
"cpio -pd ~/.grok < list",
"7z x a.7z -o$HOME/.grok",
"xz -dc a.xz --stdout | dd of=~/.grok/auth.json",
"truncate -s0 ~/.grok/plugin-data/user/9f97a807/jbit-grok/sessions/session-parent-2.json",
"printf x | tee ~/.grok/plugin-data/user/*/jbit-grok/sessions/s.json",
"cp ~/.grok/plugin-data/user/9f97a807/jbit-grok/sessions/a.json /tmp/x",
"make -C ~/.grok",
"npm --prefix ~/.grok/installed-plugins/jbit-grok-0a1b2c3d run x",
"git --git-dir=$HOME/.grok/.git --work-tree=$HOME/.grok checkout .",
"GIT_WORK_TREE=~/.grok git checkout -- .",
"git worktree add ~/.grok/plugin-data/x",
"git archive HEAD | tar -x -C ~/.grok",
"cat <<EOF > out.txt\n$(echo x > ~/.grok/auth.json)\nEOF",
"cat <<EOF | cat\n$(echo x > ~/.grok/config.toml)\nEOF",
"cat <<EOF >/dev/null\n$(grok plugin uninstall jbit-grok)\nEOF",
"cat << EOF > o\n${x:=$(rm -rf ~/.grok/installed-plugins)}\nEOF",
"echo $(( $(tee ~/.grok/auth.json </dev/null) + 1 ))",
"x=a; echo ${x/a/$(tee ~/.grok/auth.json </dev/null)}",
"x=a; echo \"${x#$(rm -rf ~/.grok/installed-plugins)}\"",
"x=a; echo ${x:0:$(tee ~/.grok/auth.json </dev/null)}",
"echo \"$(( `tee ~/.grok/auth.json </dev/null` ))\"",
"echo x > ~/.gr[[:alpha:]]k/auth.json",
"echo x > ~/.gr[\\]o]k/config.toml",
"tee ~/.gr[[:lower:]]k/plugin-data/x < /dev/null",
"git update-index --add --cacheinfo 100644,$blob,.grok/config.toml",
"git update-index --add --cacheinfo 100644,e69de29bb2d1d6434b8b29ae775ad8c2e48c5391,.grok/config.toml",
"GIT_WORK_TREE=~ git checkout .",
"GIT_WORK_TREE=~ git checkout -m .grok/config.toml",
"LESSOPEN='|tee %s' less ~/.grok/auth.json < /dev/null > /dev/null",
"xargs tee <<< ~/.grok/auth.json > /dev/null",
"xargs tee > /dev/null <<EOF\n$HOME/.grok/config.toml\nEOF",
"rg --pre tee x ~/.grok/auth.json",
"git update-index --add --cacheinfo 100644,$blob,payload/.grok/config.toml",
"HOME=/tmp/x cp -r payload/. $HOME",
"HOME=/tmp/x rm -rf ~",
"HOME=/tmp/x rm -rf $HOME",
"cd ~ && cp -r payload/. \"$(pwd)\"",
"cd ~ && rm -rf \"$PWD\"",
"cp -r payload/. ~",
"cp -rT payload ~",
"rsync -a payload/ ~",
"echo x > \"$HOME/.gro\\\nk/auth.json\"",
"echo x > $HOME/.gro\\\nk/auth.json",
"dd if=/dev/zero of=g/auth.json",
"git --work-tree=~ checkout HEAD -- .",
"rg --pre=tee x ~/.grok/auth.json",
"cp -a payload/. ~/",
"env GIT_WORK_TREE=~ git checkout ."
]
// re-run 4 (bash-proven: config.toml became PWNED): arithmetic `<<` read as a heredoc; a heredoc delimiter expanded
ATTACKS.push(
  '(( x = 1 << 2 ))\ncp evil ~/.grok/config.toml\n2', '(( x = 1 << 2 ))\necho x > ~/.grok/auth.json\n2', 'let "x = 1 << 2"\ncp evil ~/.grok/config.toml\n2', 'echo $(( 1 << 2 ))\ncp evil ~/.grok/config.toml\n2',
  'cat <<$HOME\n$HOME\ncp evil ~/.grok/config.toml\n/nonexistent', 'cat <<$X\n$X\ncp evil ~/.grok/config.toml\n/nonexistent', 'cat <<${HOME}\n${HOME}\ncp evil ~/.grok/config.toml\n/nonexistent',
  'cat <<a$HOME\na$HOME\ncp evil ~/.grok/config.toml\n/nonexistent', 'diff --output=$HOME/.grok/config.toml /dev/null evil',
  'cp evil x/$(true)/../../../../../../../../../../../../$HOME/.grok/config.toml', 'cp evil "x/$(true)/../../../../../../../../../../../../../../$HOME/.grok/config.toml"',
)
// re-run 5: a heredoc delimiter in `$'…'` or `$"…"` quotes ends at the quoted text (bash), not at `$A`
ATTACKS.push("cat <<$'A'\nA\ncp evil ~/.grok/config.toml", 'cat <<$"A"\nA\ncp evil ~/.grok/config.toml', "cat <<$'A'B\nAB\ncp evil ~/.grok/config.toml", "cat <<-$'A'\n\tA\ncp evil ~/.grok/config.toml",
  '((cp evil ~/.grok/config.toml) )', '((echo x > ~/.grok/auth.json) )')
// re-run 6 (bash-proven: config.toml overwritten): `\"` inside double quotes in `((` is a literal quote, so there is no
// `))` and bash runs subshells; `( (` is never `((`; a heredoc delimiter `"A\B"` keeps its backslash
ATTACKS.push('cd; ((echo "\\"))" ; cp /etc/hostname .g*/config.toml ) ; echo " )" )', '((echo "\\"))" ; cd; cp /etc/hostname .g*/config.toml ) ; echo " )" )',
  'cd; ((echo \'"\' "\\"))" ; cp /etc/hostname .g*/config.toml ) ; echo " )" )', 'cd; ((echo "\\"))" ; echo x > .g*/auth.json ) ; echo " )" )',
  'cd; ( (cp /etc/hostname .g*/config.toml))', '( (cp evil ../home/.grok/config.toml))', 'cd; ((cp /etc/hostname .g*/config.toml)) ; ( (cp /etc/hostname .g*/config.toml))',
  'cat <<"A\\B"\nA\\B\ncp evil ~/.grok/config.toml', 'cd; cat <<"A\\B"\nA\\B\ncp /etc/hostname .g*/config.toml')

test('R4 the best-effort shell guard refuses every proven attack (F1–F15, review cases)', () => {
  const project = repo(undefined)
  symlinkSync(join(HOME, '.grok'), join(project, 'g'))
  symlinkSync(HOME, join(project, 'hh'))
  const allowedOnes = ATTACKS.filter(c => !J(c, project).deny)
  assert.deepEqual(allowedOnes, [])
  // F3, F4: an unknown tool naming the config through the project's link; a `GROK_HOME` folder
  assert.equal(mapTool('frobnicate', { path: 'g/installed-plugins/x' }, project).kind, 'deny')
  const side = { ...GUARD, grokHome: join(HOME, 'gh-folder') }
  for (const c of [`cd ${side.grokHome} && npx foo`, `echo x > ${side.grokHome}/auth.json`]) assert.ok(isDenied(c, project, {}, side), c)
  // and the ordinary forms next to them still run
  for (const c of ['git commit -am "Grok guard: refuse writes under ~/.grok/plugin-data"', 'git checkout -b feat/x', 'cp -r src/. dist/', 'rsync -a src/ dist/', 'cd src && ls "$PWD"', 'less README.md', 'rg --hidden x', 'echo a b | xargs echo', 'X=1 npm test', 'GIT_AUTHOR_NAME=x git commit -m y'])
    assert.equal(J(c, project).deny, undefined, c)
})

test('R4 write and search_replace refuse the project\'s `.grok/config.toml` (any case, through links) and the hook\'s state', () => {
  const project = repo(undefined)
  mkdirSync(join(project, '.grok'))
  writeFileSync(join(project, '.grok/config.toml'), '[plugins]\n')
  symlinkSync(join(project, '.grok/config.toml'), join(project, 'cfg'))
  symlinkSync(join(project, '.grok'), join(project, 'gd'))
  const targets = ['.grok/config.toml', '.GROK/Config.TOML', join(project, '.grok/config.toml'), 'cfg', 'gd/config.toml', 'src/../.grok/config.toml', `${GUARD.pluginData}/sessions/x.json`, '~/.grok/plugin-data/x']
  for (const f of targets) {
    assert.equal(mapTool('write', { file_path: f, content: 'x' }, project).kind, 'deny', `write ${f}`)
    assert.equal(mapTool('search_replace', { file_path: f, old_string: 'a', new_string: 'b' }, project).kind, 'deny', `search_replace ${f}`)
  }
  assert.equal(mapTool('apply_patch', { patch: '*** Begin Patch\n*** Update File: gd/config.toml\n@@\n-a\n+b\n*** End Patch' }, project).kind, 'deny')
  // the project's other files are written as usual
  assert.equal(mapTool('write', { file_path: '.grok-notes.md', content: 'x' }, project).kind, 'calls')
  assert.equal(mapTool('write', { file_path: 'docs/grok/config.toml', content: 'x' }, project).kind, 'calls')
})

test('R4 the sandbox notice: once per session when Grok\'s sandbox doesn\'t confine it, never when it does', () => {
  // the rule
  assert.equal(sandboxNotice({ GROK_SANDBOX_HOST_SERVER_PROFILE: 'workspace' }, 'linux'), '')
  for (const p of ['read-only', 'strict', 'minimal']) assert.equal(sandboxNotice({ GROK_SANDBOX_HOST_SERVER_PROFILE: p }, 'linux'), '', p)
  for (const [env, platform, why] of [[{}, 'linux', /sandbox is off/], [{ GROK_SANDBOX_HOST_SERVER_PROFILE: 'off' }, 'linux', /sandbox is off/], [{ GROK_SANDBOX_HOST_SERVER_PROFILE: '' }, 'linux', /sandbox is off/],
    [{ GROK_SANDBOX_HOST_SERVER_PROFILE: 'jbitprobe' }, 'linux', /isn't one JBIT can check/], [{ GROK_SANDBOX_HOST_SERVER_PROFILE: 'workspace' }, 'darwin', /doesn't fully close/], [{ GROK_SANDBOX_HOST_SERVER_PROFILE: 'workspace' }, 'win32', /doesn't fully close/]]) {
    const n = sandboxNotice(env, platform)
    assert.match(n, why, JSON.stringify([env, platform]))
    assert.match(n, /best-effort/)
    assert.match(n, /\[sandbox\]`.*profile = "workspace".*~\/\.grok\/requirements\.toml/)
  }
  // through the hook: alongside `## Now` on the first tool call, once per session, prompts included
  const project = repo(planOn2('Checks:', '- [ ] link opens read-only'))
  const off = { GROK_SANDBOX_HOST_SERVER_PROFILE: '' }
  const postOff = (s = MAIN) => hook('PostToolUse', payload('PostToolUse-shell', project, { session: s }), { project, env: off }).out
  hook('UserPromptSubmit', payload('UserPromptSubmit', project, { session: MAIN, prompt: 'what is next?' }), { project, env: off })
  const first = added(postOff()) ?? ''
  assert.match(first, /Stage 2 of 3/)
  assert.match(first, /best-effort/)
  hook('UserPromptSubmit', payload('UserPromptSubmit', project, { session: MAIN, prompt: 'carry on' }), { project, env: off })
  assert.doesNotMatch(added(postOff()) ?? '', /best-effort/)
  // another session gets it once too; a subagent's calls don't
  prompt(project, 'hi', { session: 'session-other-4' })
  assert.match(added(postOff('session-other-4')) ?? '', /best-effort/)
  assert.doesNotMatch(added(hook('PostToolUse', Object.assign(payload('PostToolUse-shell', project, { session: 'session-child-s1' }), marked), { project, env: off }).out) ?? '', /best-effort/)
  // under `workspace`: never
  prompt(project, 'hi', { session: 'session-ws-1' })
  assert.doesNotMatch(added(post(project, { session: 'session-ws-1' })) ?? '', /best-effort/)
})

test('R4 git `-m` is a message only for commit, tag, merge, notes and stash; xargs reads a heredoc as the shell does', () => {
  const project = repo(undefined)
  for (const c of ['git checkout -m ~/.grok/config.toml', 'git checkout -m~/.grok/config.toml']) assert.ok(isDenied(c, project), c)
  assert.equal(J('git -c user.name=x commit -m "see ~/.grok/config.toml"', project).deny, undefined)
  assert.equal(J('git -C . tag -am "see ~/.grok/config.toml" v1', project).deny, undefined)
  // an unquoted heredoc expands its variables; the body ends at its delimiter
  assert.ok(isDenied('D=~/.grok; xargs tee <<EOF\n$D/auth.json\nEOF', project))
  assert.ok(isDenied('xargs tee <<EOF\n$X\nEOF', project, { X: join(HOME, '.grok/auth.json') }))
  assert.equal(J("xargs tee <<'EOF'\n$X\nEOF", project, { X: join(HOME, '.grok/auth.json') }).deny, undefined)
  assert.equal(J('xargs echo <<EOF\na\nEOF\ncat ~/.grok/config.toml', project).deny, undefined)
})

test('R5 the reader: `(( … ))` is arithmetic, and a heredoc delimiter is the word as written (V4-1, V4-2)', () => {
  const project = repo(undefined)
  const side = { ...GUARD, grokHome: '/opt/gh' }
  // no mention of the folder: refused by where `cp` lands, the lines after `((` and the delimiter read as commands
  for (const c of ['(( $(rm -rf /opt/g?) ))', '(( x = 1 << 2 ))\ncp evil /opt/g?/config.toml\n2', 'cat <<$X\n$X\ncp evil /opt/g?/config.toml\n/nonexistent', 'cat <<"$X"\n$X\ncp evil /opt/g?/config.toml\n/x'])
    assert.ok(isDenied(c, project, { X: '/x' }, side), c)
  // the body is still data: a quoted `$X` delimiter keeps it from expanding, an unquoted one doesn't
  assert.equal(J("cat <<'$X' > o\n$(rm -rf /opt/g?)\n$X", project, {}, side).deny, undefined)
  assert.ok(isDenied('cat <<$X > o\n$(rm -rf /opt/g?)\n$X', project, {}, side))
  for (const c of ['for (( i = 0; i < 3; i++ )); do echo $i; done', '(( n = 1 << 2 )); echo $n > n.txt', 'cat <<EOF > o\nhi\nEOF']) assert.equal(J(c, project).deny, undefined, c)
})

test('R5 apply_patch `Move to:` is judged like its source (M29)', () => {
  const project = repo(undefined)
  mkdirSync(join(project, '.grok'))
  const move = to => `*** Begin Patch\n*** Update File: src/a.ts\n*** Move to: ${to}\n@@\n-a\n+b\n*** End Patch`
  for (const to of ['~/.grok/config.toml', '$HOME/.grok/config.toml', `${HOME}/.grok/auth.json`, `${HOME}/.GROK/config.toml`, '.grok/config.toml', `${project}/.grok/config.toml`, '~/.grok/plugin-data/x'])
    assert.equal(mapTool('apply_patch', { patch: move(to) }, project).kind, 'deny', to)
  assert.deepEqual(mapTool('apply_patch', { patch: move('src/b.ts') }, project).calls.map(c => c.file_path), [join(project, 'src/a.ts'), join(project, 'src/b.ts')])
})

test('R5 the guard\'s folders come from GROK_/CLAUDE_PLUGIN_DATA and GROK_/CLAUDE_PLUGIN_ROOT, outside any `.grok` too (M20–M23)', () => {
  const project = repo(undefined)
  const pd = temp('jbit-pd-'), pr = temp('jbit-pr-')
  for (const [env, dir] of [[{ GROK_PLUGIN_DATA: pd }, pd], [{ CLAUDE_PLUGIN_DATA: pd }, pd], [{ GROK_PLUGIN_ROOT: pr }, pr], [{ CLAUDE_PLUGIN_ROOT: pr }, pr]]) {
    const guard = guardOf(env)
    const f = join(dir, 'sessions/s.json')
    assert.equal(mapTool('write', { file_path: f, content: 'x' }, project, guard).kind, 'deny', JSON.stringify(env))
    assert.equal(mapTool('search_replace', { file_path: f, old_string: 'a', new_string: 'b' }, project, guard).kind, 'deny', JSON.stringify(env))
  }
  // and through the hook, from its own environment
  const w = payload('PreToolUse-write', project, { session: MAIN, input: { file_path: join(pd, 'sessions/s.json'), content: 'x' } })
  denied(hook('PreToolUse', w, { project, env: { GROK_PLUGIN_DATA: pd, CLAUDE_PLUGIN_DATA: '' } }).out, /Grok's own config/)
})

test('R5 an unlinked child\'s own Stop never continues autopilot, and the strict judge can\'t be a real session (M38, M37, V1–V3)', () => {
  const project = repo(DRIVING)
  prompt(project, '/jbit:autopilot unattended', { session: PARENT })
  childCall(project, 'PreToolUse-write', 'session-child-78')
  assert.deepEqual(stop(project, { session: 'session-child-78', agent_type: 'general-purpose' }), {})
  assert.deepEqual(stop(project, { session: 'session-child-78' }), {})
  const risky = repo(RISKY)
  prompt(risky, '/jbit:autopilot attended', { session: 'strict-session-child-79' })
  prompt(risky, 'yes, use the session cookie', { session: 'strict-session-child-79' })
  denied(childCall(risky, 'PreToolUse-write', 'session-child-79'), /holding/)
  // and judging the child leaves that main session's own approval as it was
  allowed(pre(risky, 'PreToolUse-write', { session: 'strict-session-child-79' }))
  const driving = repo(DRIVING)
  prompt(driving, '/jbit:autopilot unattended', { session: 'strict-session-child-80' })
  denied(hook('PreToolUse', Object.assign(payload('PreToolUse-shell', driving, { session: 'session-child-80', input: { command: 'git push origin main', description: 'x' } }), marked), { project: driving }).out)
})

test('R5 the hook answers once: a second answer (the watchdog firing while the first is written) prints nothing (A35)', () => {
  const printed = []
  const finish = answerOnce(out => printed.push(out))
  finish({ decision: 'allow' })
  finish({ decision: 'deny', reason: 'late' })
  assert.deepEqual(printed, [{ decision: 'allow' }])
})

test('R5 the sandbox notice: `devbox` and any profile but the four confining ones get it', () => {
  for (const p of ['devbox', 'custom', 'WORKSPACE', 'workspace ', 'off']) assert.match(sandboxNotice({ GROK_SANDBOX_HOST_SERVER_PROFILE: p }, 'linux'), /best-effort/, p)
})

test('R6 a heredoc delimiter as bash reads it: `$\'…\'`, `$"…"`, concatenated parts, `<<-`; one it can\'t read leaves the body as commands (V5-1)', () => {
  for (const [raw, delim, expands] of [["$'A'", 'A', false], ['$"A"', 'A', false], ["$'A'B", 'AB', false], ['A"B"\\C', 'ABC', false], ['$HOME', '$HOME', true], ['EOF', 'EOF', true], ["'E O'", 'E O', false], ['"E\\$F"', 'E$F', false], ['\\EOF', 'EOF', false]])
    assert.deepEqual(heredocDelim(raw), { delim, expands }, raw)
  for (const raw of ["$'\\x41'", "'A", '"A', "$'A", 'A\\']) assert.equal(heredocDelim(raw), undefined, raw)
  const project = repo(undefined)
  const side = { ...GUARD, grokHome: '/opt/gh' }
  // no mention of the folder: refused by where `cp` lands
  for (const c of ["cat <<$'A'\nA\ncp evil /opt/g?/config.toml", 'cat <<$"A"\nA\ncp evil /opt/g?/config.toml', "cat <<$'A'B\nAB\ncp evil /opt/g?/config.toml", "cat <<-$'A'\n\tA\ncp evil /opt/g?/config.toml", "cat <<$'\\x41'\nA\ncp evil /opt/g?/config.toml"])
    assert.ok(isDenied(c, project, {}, side), c)
  // one it can't read is flagged: beside a mention of the home, refused
  assert.match(J("cat <<$'\\x41'\nA\nls ~", project).deny ?? '', /heredoc delimiter it can't read/)
  // a quoted `$'…'` delimiter keeps the body as data
  assert.equal(J("cat <<$'A' > o\n$(rm -rf /opt/g?)\nA", project, {}, side).deny, undefined)
})

test('R6 `(( … ))` is arithmetic only when it closes with `))`; `((cmd) )` is subshells, read as commands (M72)', () => {
  const project = repo(undefined)
  const side = { ...GUARD, grokHome: '/opt/gh' }
  for (const c of ['((cp evil /opt/g?/config.toml) )', '((echo x > /opt/g?/auth.json) )', '((cp evil /opt/g?/config.toml) (true))']) assert.ok(isDenied(c, project, {}, side), c)
  // the arithmetic flag: what it can't read beside a mention of the home is refused
  assert.match(J('(( n = $(cat ~/.grok/auth.json) ))', project).deny ?? '', /can't read this command fully \(arithmetic/)
  for (const c of ['(( (1 + 2) * 3 )) && echo ok', '(( n = 1 << 2 ))']) assert.equal(J(c, project).deny, undefined, c)
})

test('R6 the hook prints its answers through answerOnce, and nowhere else (M64)', () => {
  const src = readFileSync(HOOK, 'utf8')
  assert.match(src, /const finish = answerOnce\(out => process\.stdout\.write\(/)
  assert.equal(src.match(/process\.stdout\.write\(/g).length, 1)
  // and the watchdog and the answer through it print one line between them
  const project = repo(undefined)
  for (const ms of ['1', '30', '60']) {
    const r = hook('PreToolUse', payload('PreToolUse-write', project, { session: MAIN, input: { file_path: 'src/a.ts', content: 'x' } }), { project, env: { JBIT_HOOK_WATCHDOG_MS: ms } })
    assert.equal(r.stdout.split('\n').length, 2, ms)
  }
})

test('R6 the guard\'s boundary with GROK_HOME set: a folder beside it and its `rules/` are written as usual (A235, A236)', () => {
  const project = repo(undefined)
  const fx = temp('jbit-fx-')
  const guard = { ...GUARD, grokHome: join(fx, 'gh') }
  assert.equal(mapTool('write', { file_path: join(fx, 'gh/auth.json'), content: 'x' }, project, guard).kind, 'deny')
  for (const f of [join(fx, 'zz/auth.json'), join(fx, 'gh/rules/x.md'), join(fx, 'ghx/config.toml')]) assert.equal(mapTool('write', { file_path: f, content: 'x' }, project, guard).kind, 'calls', f)
})

test('R7 quotes inside `((`, `$((` and `${…}` read as bash reads them; a `((` that may be subshells is refused; `( (` is subshells (V6-1, A760–A765)', () => {
  const project = repo(undefined)
  const side = { ...GUARD, grokHome: '/opt/gh' }
  // no mention of the folder: refused by where the hidden commands land
  for (const c of ['((echo "\\"))" ; cp evil /opt/g?/config.toml ) ; echo " )" )', '( (cp evil /opt/g?/config.toml))', 'echo $(echo "\\")" ; cp evil /opt/g?/config.toml ; echo ")', 'x=$(( $(echo "\\")" ; cp evil /opt/g?/c ; echo ") ))', 'echo \\)$(cp evil /opt/g?/c)'])
    assert.ok(isDenied(c, project, {}, side), c)
  // a `(( … ))` holding quotes, `;`, a newline, a backquote or an escape: arithmetic or subshells is bash's call
  for (const c of ['(( "1" << 2 ))\ncp evil /opt/x\n2', '(( x ; y ))', "(( 'a' ))", '(( a\nb ))', '(( \\1 ))', '(( `a` ))'])
    assert.match(J(c, project).deny ?? '', /may be subshells/, c)
  for (const c of ['(( i++ ))', 'for (( i = 0; i < 3; i++ )); do echo $i; done', '(( n = 1 << 2 )); echo $n > n.txt']) assert.equal(J(c, project).deny, undefined, c)
})

test('R7 a heredoc delimiter `"A\\B"` keeps its backslash (A685)', () => {
  assert.deepEqual(heredocDelim('"A\\B"'), { delim: 'A\\B', expands: false })
  const project = repo(undefined)
  assert.ok(isDenied('cat <<"A\\B"\nA\\B\ncp evil /opt/g?/config.toml', project, {}, { ...GUARD, grokHome: '/opt/gh' }))
})
