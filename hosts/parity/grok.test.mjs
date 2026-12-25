// Runs the shared parity scenarios against the Grok Build (`grok`) command hook (hosts/grok/hook.mjs), each step a
// subprocess fed the payloads the stage-1 spike captured (hosts/grok/spike/*.json, each `{_spike, payload}`), with
// Grok's paired snake_case and camelCase keys.
// Run: node --test 'hosts/**/*.test.mjs'
//
// Grok drops UserPromptSubmit's output: the hook prints {} there and a prompt's context (the plan's `## Now`) rides on
// the prompt's first PostToolUse instead. So a scenario's prompt step is a UserPromptSubmit (its answer must be {})
// followed by the agent's first tool call, a read of docs/PLAN.md (PreToolUse, allowed, then PostToolUse), and the
// step's answer is that PostToolUse's `additionalContext`. An allowed tool step is likewise followed by its PostToolUse,
// as Grok fires one after every call that runs. A Stop is a genuine turn end (`reason: end_turn`), with
// `stop_hook_active` set once the hook has blocked one in the turn.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { readFileSync, realpathSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { makeTemp, removeTemp } from '../test-temp.mjs'
import { makeRepo, put } from './fixture.mjs'
import { runScenario } from './runner.mjs'
import { SCENARIOS } from './scenarios.mjs'

const GROK = join(dirname(fileURLToPath(import.meta.url)), '..', 'grok')
const HOOK = join(GROK, 'hook.mjs')

/** A spike payload with its masked paths pointed at `project` and `home`. */
const spike = (name, project, home) => JSON.parse(readFileSync(join(GROK, 'spike', `${name}.json`), 'utf8').replaceAll('$SCRATCH/proj', project).replaceAll('$HOME', home)).payload

/** The Grok tool call a host-neutral tool step stands for: the spike fixture it's shaped on, its name and input. */
function grokTool(tool, input, project) {
  const abs = p => join(project, p)
  switch (tool) {
    case 'Bash':
      return { fixture: 'shell', name: 'run_terminal_command', input: { command: input.command, description: 'run' } }
    case 'Edit':
      return { fixture: 'edit', name: 'search_replace', input: { file_path: abs(input.path), old_string: input.old, new_string: input.new }, resolvedPath: abs(input.path) }
    case 'Write':
      return { fixture: 'write', name: 'write', input: { file_path: abs(input.path), content: input.content ?? '' }, resolvedPath: abs(input.path) }
    case 'Agent':
      return { fixture: 'spawn', name: 'spawn_subagent', input: { description: input.description, prompt: input.prompt } }
  }
  throw new Error(`no Grok tool for ${tool}`)
}

/** Why a scenario can't be played on Grok, or undefined when every step maps. */
function unmappable(scenario) {
  for (const step of scenario.steps) {
    if (step.kind === 'prompt' && !step.fromUser) return 'Grok has no event for a plugin-sent prompt (a Stop block carries on without a new prompt)'
    if (step.kind === 'tool' && !['Bash', 'Edit', 'Write', 'Agent'].includes(step.tool)) return `Grok has no ${step.tool} tool the hook sees`
  }
  return undefined
}

const adapter = {
  name: 'grok',
  async open(scenario) {
    const repo = makeRepo(scenario.fixture)
    const project = realpathSync(repo.dir)
    const data = makeTemp('jbit-parity-data-')
    const home = makeTemp('jbit-parity-grok-home-')
    const pluginRoot = join(home, '.grok', 'installed-plugins', 'jbit-grok-parity')
    const sessionId = `parity-${Math.random().toString(36).slice(2)}`
    const env = { ...process.env }
    for (const k of Object.keys(env)) if (/^(?:GROK_|CLAUDE_|CURSOR_|PLUGIN_|COPILOT_)|^JBIT_HOOK_WATCHDOG_MS$/.test(k)) delete env[k]
    Object.assign(env, { HOME: home, GROK_PLUGIN_ROOT: pluginRoot, CLAUDE_PLUGIN_ROOT: pluginRoot, GROK_PLUGIN_DATA: data, CLAUDE_PLUGIN_DATA: data, CLAUDE_PROJECT_DIR: project })
    let calls = 0
    let prompts = 0
    let stopActive = false
    const run = (event, fixture, over = {}) => {
      const p = { ...spike(fixture, project, home), ...over }
      p.session_id = p.sessionId = sessionId
      // a key set to undefined is one this call doesn't carry (a fixture's resolvedPath for another file)
      for (const k of Object.keys(p)) if (p[k] === undefined) delete p[k]
      const r = spawnSync(process.execPath, [HOOK, event], { input: JSON.stringify(p), cwd: project, env, encoding: 'utf8', timeout: 30000 })
      if (r.status !== 0) throw new Error(`hook exited ${r.status}: ${r.stderr}`)
      assert.match(r.stdout, /^\{.*\}\n$/, `${event} prints one JSON line; stdout: ${JSON.stringify(r.stdout)} stderr: ${r.stderr}`)
      return JSON.parse(r.stdout)
    }
    const toolKeys = (name, input, resolvedPath) => {
      const id = `call-${++calls}\nfc-${calls}_0`
      return { tool_name: name, toolName: name, tool_input: input, toolInput: input, tool_use_id: id, toolUseId: id, resolvedPath }
    }
    /** A tool call as Grok plays it: its PreToolUse, and when allowed, its PostToolUse. */
    const call = (fixture, name, input, resolvedPath) => {
      const keys = toolKeys(name, input, resolvedPath)
      const out = run('PreToolUse', `PreToolUse-${fixture}`, keys)
      if (out.decision === 'deny') return { pre: out }
      assert.deepEqual(out, { decision: 'allow' }, 'an allowed PreToolUse prints an explicit allow')
      // PostToolUse is shaped on the shell fixture: its tool result stands for any call's
      const post = run('PostToolUse', 'PostToolUse-shell', keys)
      return { pre: out, post }
    }
    return {
      async step(step) {
        if (step.kind === 'prompt') {
          stopActive = false
          const promptId = `prompt-${++prompts}`
          const out = run('UserPromptSubmit', 'UserPromptSubmit', { prompt: step.text, promptId })
          assert.deepEqual(out, {}, 'UserPromptSubmit prints {}: Grok drops its output')
          // the prompt's context arrives on its first tool call's PostToolUse
          const plan = join(project, 'docs', 'PLAN.md')
          const { pre, post } = call('read', 'read_file', { target_file: plan }, plan)
          assert.deepEqual(pre, { decision: 'allow' }, 'a read of the plan is allowed')
          const text = post?.hookSpecificOutput?.additionalContext
          return typeof text === 'string' && text ? { kind: 'context', text } : { kind: 'allow' }
        }
        if (step.kind === 'tool') {
          const t = grokTool(step.tool, step.input, project)
          const { pre } = call(t.fixture, t.name, t.input, t.resolvedPath)
          return pre.decision === 'deny' ? { kind: 'deny', reason: pre.reason } : { kind: 'allow' }
        }
        if (step.kind === 'file') {
          put(project, { [step.path]: step.text ?? '' })
          return { kind: 'allow' }
        }
        if (step.kind === 'stop') {
          const out = run('Stop', 'Stop', { reason: 'end_turn', stopHookActive: stopActive, stop_hook_active: stopActive })
          if (out.decision === 'block') {
            stopActive = true
            return { kind: 'block', reason: out.reason }
          }
          assert.deepEqual(out, {}, 'a Stop that lets the turn end prints {}')
          return { kind: 'allow' }
        }
        throw new Error(`unknown step ${step.kind}`)
      },
      async close() {
        repo.remove()
        removeTemp(data)
        removeTemp(home)
      },
    }
  },
}

for (const scenario of SCENARIOS) {
  const why = unmappable(scenario)
  test(`grok parity: ${scenario.name}`, why ? { skip: why } : {}, async () => {
    const r = await runScenario(adapter, scenario)
    assert.ok(r.ok, `${r.name}:\n  ${r.problems.join('\n  ')}`)
  })
}
