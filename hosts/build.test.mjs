// Tests for the host package build (`hosts/build.mjs`): determinism, the drift check, the leak check, the tested
// substitutions and rewrites, and the generated Copilot hook running on its own. Sources are copied to temp dirs before
// any change; `plugins/jbit/` is only read. Run: node --test hosts/
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync, execFileSync } from 'node:child_process'
import { cpSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync, appendFileSync, statSync, chmodSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { makeTemp } from './test-temp.mjs'
import { findLeaks, gapBlock, generate, loadCapability } from './build.mjs'

const HOSTS = dirname(fileURLToPath(import.meta.url))
const ROOT = dirname(HOSTS)
const BUILD = join(HOSTS, 'build.mjs')

// makeTemp removes it on exit and on SIGINT/SIGTERM
const temp = (tag = 'jbit-build-') => makeTemp(tag)

/** A copy of everything the Copilot build reads, so a test can change a source without touching the repo. */
function sources() {
  const dir = temp('jbit-build-src-')
  for (const p of ['plugins/jbit/.claude-plugin/plugin.json', 'plugins/jbit/LICENSE', 'plugins/jbit/skills', 'plugins/jbit/hooks', 'hosts/copilot', 'hosts/core', 'docs/hosts.md']) {
    cpSync(join(ROOT, p), join(dir, p), { recursive: true, filter: s => !s.endsWith('.test.mjs') })
  }
  return dir
}

const build = (...args) => spawnSync(process.execPath, [BUILD, 'copilot', ...args], { encoding: 'utf8', timeout: 60000 })

/** Every file under `dir`, as relative path → bytes. */
function snapshot(dir) {
  const out = {}
  const walk = d => {
    for (const name of readdirSync(d).sort()) {
      const p = join(d, name)
      if (statSync(p).isDirectory()) walk(p)
      else out[relative(dir, p)] = readFileSync(p).toString('base64')
    }
  }
  walk(dir)
  return out
}

// ---- determinism ----

test('building twice gives identical bytes, and the second run writes nothing', () => {
  const out = temp()
  const a = build('--out', out)
  assert.equal(a.status, 0, a.stderr)
  const first = snapshot(out)
  assert.ok(first['plugins/jbit-copilot/plugin.json'] && first['.github/plugin/marketplace.json'])
  const b = build('--out', out)
  assert.equal(b.status, 0, b.stderr)
  assert.match(b.stdout, /wrote 0\b/)
  assert.deepEqual(snapshot(out), first)
  // and in memory: two generations agree byte for byte
  const g1 = generate({ src: ROOT, host: 'copilot' }).files
  const g2 = generate({ src: ROOT, host: 'copilot' }).files
  assert.deepEqual([...g1], [...g2])
  assert.deepEqual([...g1.keys()], [...g1.keys()].sort())
})

test('the committed package is current: --check passes on the repo', () => {
  const r = build('--check')
  assert.equal(r.status, 0, r.stdout + r.stderr)
})

// ---- what it generates ----

test('plugin.json, marketplace and hooks.json follow the spike\'s working layout', () => {
  const { files } = generate({ src: ROOT, host: 'copilot' })
  const src = JSON.parse(readFileSync(join(ROOT, 'plugins/jbit/.claude-plugin/plugin.json'), 'utf8'))
  const plugin = JSON.parse(files.get('plugins/jbit-copilot/plugin.json'))
  assert.equal(plugin.name, 'jbit')
  assert.equal(plugin.version, src.version)
  assert.equal(plugin.license, src.license)
  assert.equal(plugin.skills, 'skills/')
  assert.equal(plugin.hooks, 'hooks/hooks.json')
  const mkt = JSON.parse(files.get('.github/plugin/marketplace.json'))
  assert.deepEqual(mkt.plugins.map(p => [p.name, p.source, p.version]), [['jbit', './plugins/jbit-copilot', src.version]])
  const hooks = JSON.parse(files.get('plugins/jbit-copilot/hooks/hooks.json'))
  assert.equal(hooks.version, 1)
  assert.deepEqual(Object.keys(hooks.hooks).sort(), ['agentStop', 'postToolUse', 'preToolUse', 'sessionStart', 'userPromptTransformed'])
  for (const [event, list] of Object.entries(hooks.hooks)) {
    assert.deepEqual(list, [{ type: 'command', bash: `node "\${PLUGIN_ROOT}/scripts/hook.mjs" ${event}`, timeoutSec: 30 }])
  }
})

test('skills keep bare names and get one mapping section at the end', () => {
  const { files } = generate({ src: ROOT, host: 'copilot' })
  const names = readdirSync(join(ROOT, 'plugins/jbit/skills')).sort()
  for (const name of names) {
    const text = files.get(`plugins/jbit-copilot/skills/${name}/SKILL.md`)
    assert.ok(text, name)
    assert.match(text, new RegExp(`^---\\nname: ${name}\\n`))
    assert.equal(text.split('\n## On GitHub Copilot CLI\n').length, 2, name)
    assert.match(text.split('## On GitHub Copilot CLI')[1], /`task`/)
  }
})

test('scripts are copied with their imports rewritten inside the package, and a source hash manifest', () => {
  const { files } = generate({ src: ROOT, host: 'copilot' })
  assert.match(files.get('plugins/jbit-copilot/scripts/hook.mjs'), /import\('\.\/core\/index\.mjs'\)/)
  assert.match(files.get('plugins/jbit-copilot/scripts/core/dispatch.mjs'), /'\.\.\/hooks\/register\.ts'/)
  assert.equal(files.get('plugins/jbit-copilot/scripts/hooks/shell.ts'), readFileSync(join(ROOT, 'plugins/jbit/hooks/shell.ts'), 'utf8'))
  const manifest = JSON.parse(files.get('plugins/jbit-copilot/GENERATED.json'))
  assert.match(manifest.sources['plugins/jbit/hooks/register.ts'], /^[0-9a-f]{64}$/)
  assert.match(manifest.sources['hosts/copilot/capability.json'], /^[0-9a-f]{64}$/)
  for (const [path, text] of files) if (path.includes('/scripts/')) assert.doesNotMatch(text, /['"](\.\.\/)+plugins\//, path)
})

test('frontmatter scalars a strict YAML parser would reject are quoted (Copilot failed on `: ` in a description)', () => {
  const { files } = generate({ src: ROOT, host: 'copilot' })
  let quoted = 0
  for (const [path, text] of files) {
    if (!path.endsWith('SKILL.md')) continue
    const front = text.split('\n---\n')[0].split('\n').slice(1)
    for (const line of front) {
      const [, key, value] = /^([a-z-]+): (.*)$/.exec(line) ?? []
      assert.ok(key, `${path}: ${line}`)
      if (value.startsWith('"')) {
        quoted++
        assert.equal(typeof JSON.parse(value), 'string', path)
      } else assert.doesNotMatch(value, /: | #|^[\[{&*!|>'%@`]/, `${path}: ${key}`)
    }
  }
  assert.ok(quoted >= 3, `quoted ${quoted}`)
  // the text itself is unchanged
  const src = readFileSync(join(ROOT, 'plugins/jbit/skills/plan/SKILL.md'), 'utf8')
  const desc = /^description: (.*)$/m.exec(src)[1]
  assert.equal(JSON.parse(/^description: (.*)$/m.exec(files.get('plugins/jbit-copilot/skills/plan/SKILL.md'))[1]), desc)
})

// ---- drift ----

for (const [what, change] of [
  ['a skill', src => appendFileSync(join(src, 'plugins/jbit/skills/fix/SKILL.md'), '\nOne more line.\n')],
  ['a hook module', src => appendFileSync(join(src, 'plugins/jbit/hooks/shell.ts'), '\n// changed\n')],
  ['a core module', src => appendFileSync(join(src, 'hosts/core/engine.mjs'), '\n// changed\n')],
  [
    'the capability file',
    src => {
      const p = join(src, 'hosts/copilot/capability.json')
      const cap = JSON.parse(readFileSync(p, 'utf8'))
      cap.hooks.timeoutSec = 20
      writeFileSync(p, JSON.stringify(cap, null, 2))
    },
  ],
]) {
  test(`drift: --check fails when ${what} changed, and passes after a rebuild`, () => {
    const src = sources()
    const out = temp()
    assert.equal(build('--src', src, '--out', out).status, 0)
    assert.equal(build('--src', src, '--out', out, '--check').status, 0)
    change(src)
    const r = build('--src', src, '--out', out, '--check')
    assert.notEqual(r.status, 0)
    assert.match(r.stderr, /drift/)
    assert.equal(build('--src', src, '--out', out).status, 0)
    const again = build('--src', src, '--out', out, '--check')
    assert.equal(again.status, 0, again.stderr)
  })
}

test('drift: a stray file in the package, or an edited generated file, fails --check', () => {
  const out = temp()
  assert.equal(build('--out', out).status, 0)
  writeFileSync(join(out, 'plugins/jbit-copilot/skills/stray.md'), 'x')
  let r = build('--out', out, '--check')
  assert.notEqual(r.status, 0)
  assert.match(r.stderr, /extra: plugins\/jbit-copilot\/skills\/stray\.md/)
  assert.equal(build('--out', out).status, 0)
  appendFileSync(join(out, 'plugins/jbit-copilot/skills/plan/SKILL.md'), 'hand edit\n')
  r = build('--out', out, '--check')
  assert.notEqual(r.status, 0)
  assert.match(r.stderr, /differs: plugins\/jbit-copilot\/skills\/plan\/SKILL\.md/)
})

// ---- README gap list ----

/** The host doc's generated block, between its markers. */
function readmeBlock(text, cap) {
  const { start, end } = cap.readme
  const a = text.indexOf(start)
  const b = text.indexOf(end)
  assert.ok(a !== -1 && b > a, `${cap.readme.path} lacks the gap block markers`)
  return text.slice(a + start.length, b)
}

test('host doc gap list: docs/hosts.md lists every capability.json gap, in order, and nothing else', () => {
  const cap = loadCapability(ROOT, 'copilot')
  const block = readmeBlock(readFileSync(join(ROOT, 'docs/hosts.md'), 'utf8'), cap)
  assert.equal(block, `\n${gapBlock(cap)}\n`)
  const items = block.split('\n').filter(l => l.startsWith('- '))
  assert.equal(items.length, cap.gaps.length)
  cap.gaps.forEach((g, i) => {
    assert.ok(items[i].includes(g.what), `item ${i + 1} lacks ${g.what}`)
    assert.ok(items[i].includes(g.why), `item ${i + 1} lacks the why of ${g.id}`)
  })
  // the stage-4 gaps the host doc must carry: present in capability.json, so present in the block by the loop above
  for (const id of ['hook-crash', 'subagent-hold-unproven']) assert.ok(cap.gaps.some(g => g.id === id), `capability.json lacks the ${id} gap`)
  // the build owns only the block: the rest of docs/hosts.md is the repo's own text
  const { files } = generate({ src: ROOT, host: 'copilot' })
  assert.equal(files.get('docs/hosts.md'), readFileSync(join(ROOT, 'docs/hosts.md'), 'utf8'))
})

test('host doc gap list: a gap changed in capability.json fails --check naming docs/hosts.md, and a rebuild fixes it', () => {
  const src = sources()
  const out = temp()
  assert.equal(build('--src', src, '--out', out).status, 0)
  assert.equal(build('--src', src, '--out', out, '--check').status, 0)
  const p = join(src, 'hosts/copilot/capability.json')
  const cap = JSON.parse(readFileSync(p, 'utf8'))
  cap.gaps[0].why = 'A changed reason.'
  writeFileSync(p, JSON.stringify(cap, null, 2))
  const r = build('--src', src, '--out', out, '--check')
  assert.notEqual(r.status, 0)
  assert.match(r.stderr, /differs: docs\/hosts\.md/)
  const outside = text => {
    const a = text.indexOf(cap.readme.start)
    const b = text.indexOf(cap.readme.end)
    return [text.slice(0, a), text.slice(b)]
  }
  const before = outside(readFileSync(join(out, 'docs/hosts.md'), 'utf8'))
  assert.equal(build('--src', src, '--out', out).status, 0)
  assert.equal(build('--src', src, '--out', out, '--check').status, 0)
  const after = readFileSync(join(out, 'docs/hosts.md'), 'utf8')
  assert.ok(readmeBlock(after, cap).includes('A changed reason.'))
  // only the block changed: the text before and after it is byte-identical
  assert.deepEqual(outside(after), before)
})

test('host doc gap list: a hand edit inside the block fails --check; prose outside it is the doc\'s own', () => {
  const src = sources()
  const cap = loadCapability(src, 'copilot')
  const readme = join(src, 'docs/hosts.md')
  const text = readFileSync(readme, 'utf8')
  writeFileSync(readme, text.replace(cap.readme.end, `- a hand-added gap\n${cap.readme.end}`))
  let r = build('--src', src, '--out', src, '--check')
  assert.notEqual(r.status, 0)
  assert.match(r.stderr, /differs: docs\/hosts\.md/)
  assert.equal(build('--src', src, '--out', src).status, 0)
  assert.equal(readFileSync(readme, 'utf8'), text)
  const edited = text.replace('## GitHub Copilot CLI', 'Some new prose.\n\n## GitHub Copilot CLI')
  assert.notEqual(edited, text, 'the prose edit must change docs/hosts.md')
  writeFileSync(readme, edited)
  r = build('--src', src, '--out', src, '--check')
  assert.equal(r.status, 0, r.stderr)
})

for (const bad of ['/etc/README.md', '../README.md', 'docs/../../README.md']) {
  test(`host doc gap list: readme.path ${bad} (absolute or with ..) fails the build`, () => {
    const src = sources()
    const p = join(src, 'hosts/copilot/capability.json')
    const cap = JSON.parse(readFileSync(p, 'utf8'))
    cap.readme.path = bad
    writeFileSync(p, JSON.stringify(cap, null, 2))
    const out = temp()
    const r = build('--src', src, '--out', out)
    assert.notEqual(r.status, 0)
    assert.match(r.stderr, /readme\.path must be a relative path inside the repo/)
    assert.deepEqual(readdirSync(out), [])
  })
}

test('host doc gap list: a host doc without the markers fails the build', () => {
  const src = sources()
  const cap = loadCapability(src, 'copilot')
  const readme = join(src, 'docs/hosts.md')
  writeFileSync(readme, readFileSync(readme, 'utf8').replace(cap.readme.start, ''))
  const r = build('--src', src, '--out', temp())
  assert.notEqual(r.status, 0)
  assert.match(r.stderr, /docs\/hosts\.md/)
})

// ---- leaks ----

test('leak check: the real output has no leak', () => {
  const { files } = generate({ src: ROOT, host: 'copilot' })
  assert.deepEqual(findLeaks(files, loadCapability(ROOT, 'copilot')), [])
})

test('leak check: a Claude-only name planted outside the mapping section fails the build and --check', () => {
  const src = sources()
  const out = temp()
  assert.equal(build('--src', src, '--out', out).status, 0)
  appendFileSync(join(src, 'plugins/jbit/skills/resume/SKILL.md'), '\nAsk with AskUserQuestion, or set CLAUDE_PLUGIN_ROOT.\n')
  for (const r of [build('--src', src, '--out', out), build('--src', src, '--out', out, '--check')]) {
    assert.notEqual(r.status, 0)
    assert.match(r.stderr, /leak: plugins\/jbit-copilot\/skills\/resume\/SKILL\.md:\d+ AskUserQuestion/)
    assert.match(r.stderr, /CLAUDE_PLUGIN_ROOT/)
  }
  // the failed build wrote nothing
  assert.doesNotMatch(readFileSync(join(out, 'plugins/jbit-copilot/skills/resume/SKILL.md'), 'utf8'), /CLAUDE_PLUGIN_ROOT/)
})

test('leak check: the same names inside the mapping section are allowed', () => {
  const cap = loadCapability(ROOT, 'copilot')
  const files = new Map([['plugins/jbit-copilot/skills/x/SKILL.md', `---\nname: x\n---\nok\n\n${cap.mapping.heading}\n\nAskUserQuestion and the Agent tool.\n`]])
  assert.deepEqual(findLeaks(files, cap), [])
  files.set('plugins/jbit-copilot/skills/y/SKILL.md', '---\nname: y\n---\nThe Agent tool.\n')
  assert.deepEqual(findLeaks(files, cap).map(l => l.file), ['plugins/jbit-copilot/skills/y/SKILL.md'])
})

test('--check also leak-scans the files on disk: a hand-planted term outside the mapping section reports leak:', () => {
  const out = temp()
  assert.equal(build('--out', out).status, 0)
  const skill = join(out, 'plugins/jbit-copilot/skills/plan/SKILL.md')
  writeFileSync(skill, readFileSync(skill, 'utf8').replace('\n## On GitHub Copilot CLI\n', '\nAsk with AskUserQuestion.\n\n## On GitHub Copilot CLI\n'))
  const mkt = join(out, '.github/plugin/marketplace.json')
  writeFileSync(mkt, readFileSync(mkt, 'utf8').replace('JBIT for GitHub Copilot CLI', 'JBIT for Claude Code'))
  const r = build('--out', out, '--check')
  assert.notEqual(r.status, 0)
  assert.match(r.stderr, /leak: plugins\/jbit-copilot\/skills\/plan\/SKILL\.md:\d+ AskUserQuestion/)
  assert.match(r.stderr, /leak: \.github\/plugin\/marketplace\.json:\d+ Claude/)
  assert.match(r.stderr, /differs: plugins\/jbit-copilot\/skills\/plan\/SKILL\.md/)
  // a term inside the mapping section on disk is not a leak (only drift)
  assert.equal(build('--out', out).status, 0)
  appendFileSync(skill, 'AskUserQuestion again.\n')
  const r2 = build('--out', out, '--check')
  assert.notEqual(r2.status, 0)
  assert.doesNotMatch(r2.stderr, /leak:/)
})

test('Copilot wording: no compaction promise, lowercase explore agents, security-review marked as listed but unseen', () => {
  const { files } = generate({ src: ROOT, host: 'copilot' })
  const cap = loadCapability(ROOT, 'copilot')
  const autopilot = files.get('plugins/jbit-copilot/skills/autopilot/SKILL.md')
  assert.doesNotMatch(autopilot, /compacts the context/)
  assert.match(autopilot.split(cap.mapping.heading)[0], /doesn't compact the context on Copilot, which manages its own context/)
  assert.ok(cap.gaps.some(g => g.id === 'compaction'))
  const plan = files.get('plugins/jbit-copilot/skills/plan/SKILL.md')
  assert.doesNotMatch(plan, /`Explore`/)
  assert.match(plan, /`explore` agents/)
  const section = plan.split(cap.mapping.heading)[1]
  assert.match(section, /`security-review` is listed in the `task` tool's agent types but wasn't seen called/)
})

// ---- substitutions, rewrites, self-containment ----

test('a substitution that no longer matches its source fails the build', () => {
  const src = sources()
  const p = join(src, 'plugins/jbit/skills/approve/SKILL.md')
  writeFileSync(p, readFileSync(p, 'utf8').replace('The hook ignores a skill Claude invoked', 'The hook ignores a skill you invoked'))
  const r = build('--src', src, '--out', temp())
  assert.notEqual(r.status, 0)
  assert.match(r.stderr, /substitution matches nothing: The hook ignores a skill Claude invoked/)
})

test('a rewrite that no longer matches fails the build', () => {
  const src = sources()
  const p = join(src, 'hosts/core/dispatch.mjs')
  writeFileSync(p, readFileSync(p, 'utf8').replace("'../../plugins/jbit/hooks/register.ts'", "'../../plugins/jbit/hooks/register2.ts'"))
  const r = build('--src', src, '--out', temp())
  assert.notEqual(r.status, 0)
  assert.match(r.stderr, /rewrite/)
})

test('an import that leaves the package fails the build', () => {
  const src = sources()
  appendFileSync(join(src, 'hosts/core/index.mjs'), "\nimport '../../outside.mjs'\n")
  const r = build('--src', src, '--out', temp())
  assert.notEqual(r.status, 0)
  assert.match(r.stderr, /outside the package|not in the package/)
})

test('a hooks.json event the hook does not handle fails the build', () => {
  const src = sources()
  const p = join(src, 'hosts/copilot/capability.json')
  const cap = JSON.parse(readFileSync(p, 'utf8'))
  cap.hooks.events.push('subagentStop')
  writeFileSync(p, JSON.stringify(cap))
  const r = build('--src', src, '--out', temp())
  assert.notEqual(r.status, 0)
  assert.match(r.stderr, /subagentStop/)
})

// ---- the generated hook runs on its own ----

const GIT_ENV = { GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' }
function repo() {
  const dir = temp('jbit-build-repo-')
  const git = (...a) => execFileSync('git', a, { cwd: dir, env: { ...process.env, ...GIT_ENV } })
  git('init', '-q', '-b', 'main')
  mkdirSync(join(dir, 'docs'))
  writeFileSync(join(dir, 'docs/PLAN.md'), '# Plan\n\n## Now\nStage 1 of 2 · Thing\nMode: autopilot\n\n## Stages\n- [ ] 1. Thing — a\n- [ ] 2. Other — b\n')
  git('add', '-A')
  git('commit', '-q', '-m', 'init')
  return dir
}

function runHook(script, cwd, event, payload, env) {
  const baseEnv = { ...process.env }
  delete baseEnv.COPILOT_PROJECT_DIR
  delete baseEnv.CLAUDE_PROJECT_DIR
  const r = spawnSync(process.execPath, [script, event], { cwd, input: JSON.stringify(payload), env: { ...baseEnv, ...env }, encoding: 'utf8', timeout: 30000 })
  assert.equal(r.status, 0, r.stderr)
  return r.stdout.trim() ? JSON.parse(r.stdout) : {}
}

test('the generated hook, copied alone outside the repo, denies `git push` under armed autopilot', () => {
  const out = temp()
  assert.equal(build('--out', out).status, 0)
  const pkg = join(temp('jbit-build-pkg-'), 'jbit')
  cpSync(join(out, 'plugins/jbit-copilot'), pkg, { recursive: true })
  const script = join(pkg, 'scripts/hook.mjs')
  for (const cwd of [pkg, tmpdir(), join(pkg, 'scripts')]) {
    const project = repo()
    const env = { COPILOT_PLUGIN_DATA: temp('jbit-build-data-') }
    const session = 's-' + Math.random().toString(36).slice(2)
    runHook(script, cwd, 'userPromptTransformed', { sessionId: session, cwd: project, prompt: '/jbit:autopilot unattended', transformedPrompt: '/jbit:autopilot unattended' }, env)
    const out2 = runHook(script, cwd, 'preToolUse', { sessionId: session, cwd: project, toolName: 'bash', toolArgs: { command: 'git push origin main' } }, env)
    assert.equal(out2.permissionDecision, 'deny', JSON.stringify(out2))
    assert.match(out2.permissionDecisionReason, /outward/)
    const ls = runHook(script, cwd, 'preToolUse', { sessionId: session, cwd: project, toolName: 'bash', toolArgs: { command: 'ls' } }, env)
    assert.deepEqual(ls, {})
  }
})

test('the repo\'s own generated hook denies `git push` under armed autopilot', () => {
  const script = join(ROOT, 'plugins/jbit-copilot/scripts/hook.mjs')
  const project = repo()
  const env = { COPILOT_PLUGIN_DATA: temp('jbit-build-data-') }
  runHook(script, tmpdir(), 'userPromptTransformed', { sessionId: 'r', cwd: project, prompt: '/jbit:autopilot unattended', transformedPrompt: '/jbit:autopilot unattended' }, env)
  const out = runHook(script, tmpdir(), 'preToolUse', { sessionId: 'r', cwd: project, toolName: 'bash', toolArgs: { command: 'git push origin main' } }, env)
  assert.equal(out.permissionDecision, 'deny', JSON.stringify(out))
})

// ---- codex ----
// The Codex build reads the real adapter (hosts/codex/), plus the Copilot map it reuses, from a temp copy of the sources.

/** A copy of everything the Codex build reads. */
function codexSources() {
  const dir = temp('jbit-build-codex-src-')
  for (const p of ['plugins/jbit/.claude-plugin/plugin.json', 'plugins/jbit/LICENSE', 'plugins/jbit/skills', 'plugins/jbit/hooks', 'hosts/core', 'hosts/codex', 'hosts/copilot/map.mjs', 'docs/hosts.md']) {
    cpSync(join(ROOT, p), join(dir, p), { recursive: true, filter: s => !s.endsWith('.test.mjs') })
  }
  return dir
}
const codex = (...args) => spawnSync(process.execPath, [BUILD, 'codex', ...args], { encoding: 'utf8', timeout: 60000 })
const PKG = 'plugins/jbit-codex'

test('codex: building twice gives identical bytes, and the second run writes nothing', () => {
  const src = codexSources()
  const out = temp()
  const a = codex('--src', src, '--out', out)
  assert.equal(a.status, 0, a.stderr)
  const first = snapshot(out)
  const b = codex('--src', src, '--out', out)
  assert.equal(b.status, 0, b.stderr)
  assert.match(b.stdout, /wrote 0\b/)
  assert.deepEqual(snapshot(out), first)
  const g1 = generate({ src, host: 'codex' }).files
  const g2 = generate({ src, host: 'codex' }).files
  assert.deepEqual([...g1], [...g2])
  assert.deepEqual([...g1.keys()], [...g1.keys()].sort())
  assert.equal(codex('--src', src, '--out', out, '--check').status, 0)
})

test('codex: .codex-plugin/plugin.json names the plugin jbit at the source version, with LICENSE and GENERATED.json', () => {
  const src = codexSources()
  const { files } = generate({ src, host: 'codex' })
  const srcPlugin = JSON.parse(readFileSync(join(ROOT, 'plugins/jbit/.claude-plugin/plugin.json'), 'utf8'))
  const plugin = JSON.parse(files.get(`${PKG}/.codex-plugin/plugin.json`))
  assert.equal(plugin.name, 'jbit')
  assert.equal(plugin.version, srcPlugin.version)
  assert.equal(plugin.skills, './skills/')
  assert.equal(files.has(`${PKG}/plugin.json`), false)
  assert.ok(files.has(`${PKG}/LICENSE`))
  const manifest = JSON.parse(files.get(`${PKG}/GENERATED.json`))
  assert.equal(manifest.host, 'codex')
  assert.match(manifest.sources['hosts/codex/capability.json'], /^[0-9a-f]{64}$/)
  assert.ok(![...files.keys()].some(k => k.includes('.claude-plugin')), 'the package must not carry a .claude-plugin folder')
})

test('codex: 9 skills with bare names, no Claude-only frontmatter, and one "On Codex CLI" section', () => {
  const src = codexSources()
  const { files, cap } = generate({ src, host: 'codex' })
  const names = readdirSync(join(ROOT, 'plugins/jbit/skills')).sort()
  assert.equal(names.length, 9)
  for (const name of names) {
    const text = files.get(`${PKG}/skills/${name}/SKILL.md`)
    assert.ok(text, name)
    assert.match(text, new RegExp(`^---\\nname: ${name}\\n`))
    const front = text.split('\n---\n')[0].split('\n').slice(1)
    assert.deepEqual(front.map(l => l.split(':')[0]), ['name', 'description'], name)
    const desc = /^description: (.*)$/m.exec(text)[1]
    if (desc.startsWith('"')) assert.equal(typeof JSON.parse(desc), 'string')
    const parts = text.split(`\n${cap.mapping.heading}\n`)
    assert.equal(parts.length, 2, name)
    const section = parts[1]
    assert.match(section, /`\$jbit:<name>`/)
    assert.match(section, /`spawn_agent`/)
    assert.match(section, /`task_name`.*`message`/)
    assert.match(section, /`model`.*only as the plan's Models line sets them/)
    assert.match(section, /Bash → `exec_command`/)
    assert.match(section, /`apply_patch`/)
  }
})

test('codex: approve alone gets agents/openai.yaml with allow_implicit_invocation false (proven live, so no gap)', () => {
  const src = codexSources()
  const { files, cap } = generate({ src, host: 'codex' })
  const yamls = [...files.keys()].filter(k => k.endsWith('openai.yaml'))
  assert.deepEqual(yamls, [`${PKG}/skills/approve/agents/openai.yaml`])
  assert.match(files.get(yamls[0]), /^policy:\n {2}allow_implicit_invocation: false\n$/)
  assert.doesNotMatch(files.get(`${PKG}/skills/approve/SKILL.md`), /disable-model-invocation/)
  assert.ok(!cap.gaps.some(g => g.id === 'approve-implicit'), 'hidden live at stage 7: no longer a gap')
})

test('codex: hooks.json runs the hook on the four events, PreToolUse on every tool, with a raised prompt context limit', () => {
  const src = codexSources()
  const { files } = generate({ src, host: 'codex' })
  const { hooks, ...rest } = JSON.parse(files.get(`${PKG}/hooks/hooks.json`))
  assert.deepEqual(rest, {})
  assert.deepEqual(Object.keys(hooks).sort(), ['PreToolUse', 'SessionStart', 'Stop', 'UserPromptSubmit'])
  for (const [event, groups] of Object.entries(hooks)) {
    assert.equal(groups.length, 1)
    const [group] = groups
    assert.equal(group.matcher, event === 'PreToolUse' ? '*' : undefined, event)
    assert.equal(group.hooks.length, 1)
    const [h] = group.hooks
    assert.equal(h.type, 'command')
    assert.equal(h.command, `node "\${PLUGIN_ROOT}/scripts/hook.mjs" ${event}`)
    assert.ok(h.timeout > 25, `${event}: timeout ${h.timeout} must outlast the hook's 25 s watchdog`)
    if (event === 'UserPromptSubmit') assert.ok(h.additionalContextLimit >= 16000, event)
    else assert.equal(h.additionalContextLimit, undefined, event)
  }
})

test('codex: .agents/plugins/marketplace.json points at the package under its own name', () => {
  const src = codexSources()
  const { files } = generate({ src, host: 'codex' })
  const mkt = JSON.parse(files.get('.agents/plugins/marketplace.json'))
  assert.equal(mkt.name, 'jbit-local')
  assert.ok(mkt.interface.displayName)
  assert.equal(mkt.plugins.length, 1)
  const [p] = mkt.plugins
  assert.equal(p.name, 'jbit')
  assert.deepEqual(p.source, { source: 'local', path: './plugins/jbit-codex' })
  assert.deepEqual(p.policy, { installation: 'AVAILABLE', authentication: 'ON_INSTALL' })
})

test('codex: scripts are globbed from hosts/core and hosts/codex, with imports repointed inside the package', () => {
  const src = codexSources()
  // a module added to hosts/core later is picked up with no capability change; tests are never shipped
  writeFileSync(join(src, 'hosts/core/extra.mjs'), 'export const x = 1\n')
  writeFileSync(join(src, 'hosts/codex/hook.test.mjs'), 'not shipped\n')
  const { files } = generate({ src, host: 'codex' })
  const scripts = [...files.keys()].filter(k => k.startsWith(`${PKG}/scripts/`)).map(k => k.slice(PKG.length + 9))
  assert.deepEqual(scripts, [
    'copilot/map.mjs', 'core/dispatch.mjs', 'core/engine.mjs', 'core/extra.mjs', 'core/index.mjs', 'core/patch.mjs', 'handler.mjs', 'hook.mjs',
    'hooks/models.ts', 'hooks/project.ts', 'hooks/register.ts', 'hooks/secrets.ts', 'hooks/shell.ts',
    'map.mjs', 'package.json',
  ])
  // the entry script loads the handler dynamically; the handler loads the map and the core
  assert.match(files.get(`${PKG}/scripts/hook.mjs`), /import\('\.\/handler\.mjs'\)/)
  const handler = files.get(`${PKG}/scripts/handler.mjs`)
  assert.match(handler, /import\('\.\.?\/core\/index\.mjs'\)/)
  assert.match(handler, /from '\.\/map\.mjs'/)
  assert.match(files.get(`${PKG}/scripts/map.mjs`), /from '\.\/copilot\/map\.mjs'/)
  assert.match(files.get(`${PKG}/scripts/copilot/map.mjs`), /from '\.\.\/core\/patch\.mjs'/)
  assert.match(files.get(`${PKG}/scripts/core/dispatch.mjs`), /'\.\.\/hooks\/register\.ts'/)
  for (const [path, text] of files) if (path.includes('/scripts/')) assert.doesNotMatch(text, /['"](\.\.\/)+(plugins|hosts)\//, path)
})

test('codex: a missing hook.mjs fails the build with a clear message and writes nothing', () => {
  const src = codexSources()
  rmSync(join(src, 'hosts/codex/hook.mjs'))
  const out = temp()
  for (const r of [codex('--src', src, '--out', out), codex('--src', src, '--out', out, '--check')]) {
    assert.equal(r.status, 1)
    assert.match(r.stderr, /missing script hosts\/codex\/hook\.mjs/)
  }
  assert.deepEqual(readdirSync(out), [])
})

for (const [what, change] of [
  ['a skill', src => appendFileSync(join(src, 'plugins/jbit/skills/fix/SKILL.md'), '\nOne more line.\n')],
  ['a core module', src => appendFileSync(join(src, 'hosts/core/engine.mjs'), '\n// changed\n')],
  ['the hook', src => appendFileSync(join(src, 'hosts/codex/hook.mjs'), '\n// changed\n')],
  [
    'the capability file',
    src => {
      const p = join(src, 'hosts/codex/capability.json')
      const cap = JSON.parse(readFileSync(p, 'utf8'))
      cap.hooks.additionalContextLimit.UserPromptSubmit = 12000
      writeFileSync(p, JSON.stringify(cap, null, 2))
    },
  ],
]) {
  test(`codex drift: --check fails when ${what} changed, and passes after a rebuild`, () => {
    const src = codexSources()
    const out = temp()
    assert.equal(codex('--src', src, '--out', out).status, 0)
    assert.equal(codex('--src', src, '--out', out, '--check').status, 0)
    change(src)
    const r = codex('--src', src, '--out', out, '--check')
    assert.equal(r.status, 1)
    assert.match(r.stderr, /drift: plugins\/jbit-codex/)
    assert.equal(codex('--src', src, '--out', out).status, 0)
    const again = codex('--src', src, '--out', out, '--check')
    assert.equal(again.status, 0, again.stderr)
  })
}

test('codex drift: a stray file in the package or a hand-edited marketplace fails --check', () => {
  const src = codexSources()
  const out = temp()
  assert.equal(codex('--src', src, '--out', out).status, 0)
  writeFileSync(join(out, PKG, 'skills/stray.md'), 'x')
  let r = codex('--src', src, '--out', out, '--check')
  assert.equal(r.status, 1)
  assert.match(r.stderr, /extra: plugins\/jbit-codex\/skills\/stray\.md/)
  assert.equal(codex('--src', src, '--out', out).status, 0)
  const mkt = join(out, '.agents/plugins/marketplace.json')
  writeFileSync(mkt, readFileSync(mkt, 'utf8').replace('jbit-local', 'other'))
  r = codex('--src', src, '--out', out, '--check')
  assert.equal(r.status, 1)
  assert.match(r.stderr, /differs: \.agents\/plugins\/marketplace\.json/)
})

test('codex leak check: the output has none, and a Claude-only name planted outside the mapping section fails', () => {
  const src = codexSources()
  const { files, cap } = generate({ src, host: 'codex' })
  assert.deepEqual(findLeaks(files, cap), [])
  const out = temp()
  assert.equal(codex('--src', src, '--out', out).status, 0)
  appendFileSync(join(src, 'plugins/jbit/skills/resume/SKILL.md'), '\nAsk with AskUserQuestion, or run /security-review.\n')
  for (const r of [codex('--src', src, '--out', out), codex('--src', src, '--out', out, '--check')]) {
    assert.equal(r.status, 1)
    assert.match(r.stderr, /leak: plugins\/jbit-codex\/skills\/resume\/SKILL\.md:\d+ AskUserQuestion/)
    assert.match(r.stderr, /security-review/)
  }
  // on disk too: a term planted in the generated yaml is caught by --check
  const src2 = codexSources()
  const out2 = temp()
  assert.equal(codex('--src', src2, '--out', out2).status, 0)
  appendFileSync(join(out2, PKG, 'skills/approve/agents/openai.yaml'), '# disable-model-invocation\n')
  const r = codex('--src', src2, '--out', out2, '--check')
  assert.equal(r.status, 1)
  assert.match(r.stderr, /leak: plugins\/jbit-codex\/skills\/approve\/agents\/openai\.yaml:\d+ disable-model-invocation/)
})

test('codex gaps: the capability lists the gaps the stage-7 README must carry', () => {
  const cap = loadCapability(ROOT, 'codex')
  const ids = cap.gaps.map(g => g.id)
  assert.equal(ids[0], 'hook-trust', 'hook trust comes first')
  for (const id of ['hook-trust', 'hook-timeout', 'stall-detection', 'long-now', 'encrypted-brief', 'shell-writes-held', 'codex-home-guard', 'case-insensitive-fs', 'role-agents', 'claude-md', 'dollar-invocation', 'lean-agent-count', 'background-agents', 'compaction']) {
    assert.ok(ids.includes(id), `missing gap ${id}`)
  }
  // proven to work live at stage 7: no longer gaps
  for (const id of ['approve-implicit', 'subagent-hooks-unproven', 'hook-timeout-unproven']) assert.ok(!ids.includes(id), `stale gap ${id}`)
  assert.equal(new Set(ids).size, ids.length)
  for (const g of cap.gaps) assert.ok(g.what && g.why, g.id)
  assert.match(gapBlock(cap), /^- \*\*Hooks need trusting after every install and update\.\*\*/)
})

test('codex: the committed package is current (once the adapter has landed)', t => {
  if (!readdirSync(join(HOSTS, 'codex')).includes('hook.mjs')) {
    t.skip('hosts/codex/hook.mjs is not in this tree yet')
    return
  }
  const r = codex('--check')
  assert.equal(r.status, 0, r.stdout + r.stderr)
})

// ---- review fixes ----

const setFront = (src, skill, from, to) => {
  const p = join(src, `plugins/jbit/skills/${skill}/SKILL.md`)
  const text = readFileSync(p, 'utf8')
  assert.ok(text.includes(from), `${skill} has ${from}`)
  writeFileSync(p, text.replace(from, to))
}
const editCap = (src, fn) => {
  const p = join(src, 'hosts/codex/capability.json')
  const cap = JSON.parse(readFileSync(p, 'utf8'))
  fn(cap)
  writeFileSync(p, JSON.stringify(cap))
}

test('review: disable-model-invocation is read as a value (quoted, trailing comment) to decide on agents/openai.yaml', () => {
  const src = codexSources()
  setFront(src, 'approve', 'disable-model-invocation: true\n', 'disable-model-invocation: "true"  # only the user types it\n')
  let { files } = generate({ src, host: 'codex' })
  assert.ok(files.get(`${PKG}/skills/approve/agents/openai.yaml`), 'quoted true with a comment still keeps approve from implicit use')
  assert.doesNotMatch(files.get(`${PKG}/skills/approve/SKILL.md`), /disable-model-invocation/)
  setFront(src, 'approve', 'disable-model-invocation: "true"  # only the user types it\n', 'disable-model-invocation: false\n')
  ;({ files } = generate({ src, host: 'codex' }))
  assert.equal(files.get(`${PKG}/skills/approve/agents/openai.yaml`), undefined)
})

test('review: dropping disable-model-invocation: true with no openai.yaml written fails the build', () => {
  const src = codexSources()
  editCap(src, cap => delete cap.frontmatter.noImplicit)
  assert.throws(() => generate({ src, host: 'codex' }), /approve.*disable-model-invocation|disable-model-invocation.*approve/)
})

test('review: the codex build requires the hook EVENTS table, and the real hook has one it reads', () => {
  assert.notEqual(loadCapability(ROOT, 'codex').hooks.requireEventsTable, false)
  const src = codexSources()
  const p = join(src, 'hosts/codex/handler.mjs')
  writeFileSync(p, readFileSync(p, 'utf8').replaceAll('EVENTS', 'HANDLERS'))
  const r = codex('--src', src, '--out', temp())
  assert.notEqual(r.status, 0)
  assert.match(r.stderr, /EVENTS table/)
  // an event dropped from the real table is caught
  const src2 = codexSources()
  const p2 = join(src2, 'hosts/codex/handler.mjs')
  const text = readFileSync(p2, 'utf8')
  const m = /const EVENTS = \{([^}]*)\}/.exec(text)
  assert.ok(m && /\bSessionStart\b/.test(m[1]), 'the table names SessionStart')
  writeFileSync(p2, text.replace(m[0], m[0].replace(/,?\s*SessionStart\b[^,}]*/, '')))
  const r2 = codex('--src', src2, '--out', temp())
  assert.notEqual(r2.status, 0)
  assert.match(r2.stderr, /not handled by handler\.mjs: SessionStart/)
})

test('review: a dropped frontmatter key takes its indented continuation lines with it', () => {
  const src = codexSources()
  setFront(src, 'resume', '\n---\n', '\nmetadata:\n  owner: jbit\n  tier: 2\n---\n')
  editCap(src, cap => cap.frontmatter.drop.push('metadata'))
  const { files } = generate({ src, host: 'codex' })
  const front = files.get(`${PKG}/skills/resume/SKILL.md`).split('\n---\n')[0].split('\n').slice(1)
  assert.deepEqual(front.map(l => l.split(':')[0]), ['name', 'description'])
})

// ---- stage 7: live-run fixes ----

test('codex: Stop carries no additionalContextLimit (Codex rejects it); UserPromptSubmit keeps its raised one', () => {
  const src = codexSources()
  const { files } = generate({ src, host: 'codex' })
  const { hooks } = JSON.parse(files.get(`${PKG}/hooks/hooks.json`))
  assert.equal(hooks.Stop[0].hooks[0].additionalContextLimit, undefined)
  assert.ok(hooks.UserPromptSubmit[0].hooks[0].additionalContextLimit >= 16000)
})

test('codex: a package whose adapter fails to import still denies a PreToolUse with exit 0, and is silent elsewhere', () => {
  const src = codexSources()
  const out = temp()
  assert.equal(codex('--src', src, '--out', out).status, 0)
  const scripts = join(out, PKG, 'scripts')
  const project = temp('jbit-build-codex-proj-')
  const data = temp('jbit-build-codex-data-')
  const run = (event, payload) =>
    spawnSync(process.execPath, [join(scripts, 'hook.mjs'), event], {
      input: JSON.stringify({ session_id: 's', cwd: project, hook_event_name: event, ...payload }),
      cwd: project,
      env: { ...process.env, PLUGIN_DATA: data, CODEX_HOME: temp('jbit-build-codex-home-') },
      encoding: 'utf8',
      timeout: 30000,
    })
  // the entry script imports nothing of the adapter statically
  const entry = readFileSync(join(scripts, 'hook.mjs'), 'utf8')
  assert.doesNotMatch(entry, /^\s*import\s[^(]*from\s+['"]\.\.?\//m)
  for (const broken of ['map.mjs', 'core/index.mjs']) {
    const copy = temp('jbit-build-codex-pkg-')
    cpSync(scripts, copy, { recursive: true })
    writeFileSync(join(copy, broken), `${readFileSync(join(copy, broken), 'utf8')}\nexport const = ;\n`)
    const runIn = (event, payload) =>
      spawnSync(process.execPath, [join(copy, 'hook.mjs'), event], {
        input: JSON.stringify({ session_id: 's', cwd: project, hook_event_name: event, ...payload }),
        cwd: project,
        env: { ...process.env, PLUGIN_DATA: data, CODEX_HOME: temp('jbit-build-codex-home-') },
        encoding: 'utf8',
        timeout: 30000,
      })
    const r = runIn('PreToolUse', { tool_name: 'Bash', tool_input: { command: 'git push origin main' } })
    assert.equal(r.status, 0, `${broken}: ${r.stderr}`)
    const o = JSON.parse(r.stdout)
    assert.equal(o.hookSpecificOutput?.permissionDecision, 'deny', `${broken}: ${r.stdout}`)
    for (const event of ['UserPromptSubmit', 'Stop', 'SessionStart']) {
      const q = runIn(event, { prompt: 'hi' })
      assert.equal(q.status, 0, `${broken} ${event}: ${q.stderr}`)
      assert.equal(q.stdout.trim(), '', `${broken} ${event}`)
    }
  }
  // the intact package allows a plain call
  const ok = run('PreToolUse', { tool_name: 'Bash', tool_input: { command: 'ls' } })
  assert.equal(ok.status, 0, ok.stderr)
  assert.equal(ok.stdout.trim(), '')
})

// ---- skill script paths ----

test('no ${CLAUDE_ text is left anywhere in a generated skill, and the capture and report scripts ship beside the verify skill', () => {
  for (const host of ['copilot', 'codex']) {
    const { files } = generate({ src: ROOT, host })
    const pkg = loadCapability(ROOT, host).pluginDir
    const skills = [...files].filter(([f]) => f.startsWith(`${pkg}/skills/`) && f.endsWith('/SKILL.md'))
    assert.ok(skills.length > 0, `${host}: no skills generated`)
    for (const [file, text] of skills) assert.ok(!text.includes('${CLAUDE_'), `${host}: ${file} still has \${CLAUDE_ text`)
    const capture = files.get(`${pkg}/skills/verify/scripts/capture.mjs`)
    assert.equal(capture, readFileSync(join(ROOT, 'plugins/jbit/skills/verify/scripts/capture.mjs'), 'utf8'), `${host}: capture.mjs isn't copied unchanged`)
    const report = files.get(`${pkg}/skills/verify/scripts/report.mjs`)
    assert.equal(report, readFileSync(join(ROOT, 'plugins/jbit/skills/verify/scripts/report.mjs'), 'utf8'), `${host}: report.mjs isn't copied unchanged`)
    const verify = files.get(`${pkg}/skills/verify/SKILL.md`)
    assert.ok(verify.includes('`node "<verify skill folder>/scripts/report.mjs" stage docs/evidence/stage-<n>`'), `${host}: verify doesn't run the stage page by <verify skill folder>`)
    assert.ok(verify.includes('`node "<verify skill folder>/scripts/report.mjs" plan`'), `${host}: verify doesn't run the plan page by <verify skill folder>`)
    // A bare relative path would run from the project folder, where a project's own scripts/capture.mjs could sit.
    for (const [file, text] of skills) {
      assert.doesNotMatch(text, /node "scripts\//, `${host}: ${file} has a bare node "scripts/ command`)
      assert.doesNotMatch(text, /"\.\.\/verify\//, `${host}: ${file} has a relative "../verify/ command`)
    }
    const rule = "`<verify skill folder>` is the folder holding the verify skill's `SKILL.md` in the installed JBIT plugin, never a path inside the project"
    for (const s of ['verify', 'stage', 'fix']) {
      const text = files.get(`${pkg}/skills/${s}/SKILL.md`)
      assert.ok(text.includes('node "<verify skill folder>/scripts/capture.mjs"'), `${host}: ${s} doesn't run node "<verify skill folder>/scripts/capture.mjs"`)
      // the first script it runs by <verify skill folder> (footprint.mjs in verify, capture.mjs elsewhere) carries the rule
      const use = text.indexOf('node "<verify skill folder>/scripts/')
      const at = text.indexOf(rule)
      assert.ok(at > use && at - use < 200, `${host}: ${s} doesn't resolve <verify skill folder> beside its first use`)
      assert.match(text, /\*\*Script paths\.\*\* `<verify skill folder>` in a skill's command is a placeholder/, `${host}: ${s}'s mapping section doesn't explain <verify skill folder>`)
    }
    // the report script: the stage page by <verify skill folder> with the rule beside it, in verify and in stage; stage's plan page too
    for (const s of ['verify', 'stage']) {
      const text = files.get(`${pkg}/skills/${s}/SKILL.md`)
      assert.ok(text.includes(`\`node "<verify skill folder>/scripts/report.mjs" stage docs/evidence/stage-<n>\` (${rule})`), `${host}: ${s} doesn't run the stage page by <verify skill folder>, never a path inside the project`)
      assert.ok(text.includes('`node "<verify skill folder>/scripts/report.mjs" plan`'), `${host}: ${s} doesn't run the plan page by <verify skill folder>`)
    }
  }
})

test('copilot screenshot gap: what the live run proved, the headless --add-dir need, and the mapping says so', () => {
  const cap = loadCapability(ROOT, 'copilot')
  assert.ok(!cap.gaps.some(g => g.id === 'capture-path-unproven'), 'proven live at stage 3: no longer unproven')
  const gap = cap.gaps.find(g => g.id === 'capture-path-outside-project')
  for (const phrase of ['`<verify skill folder>/scripts/capture.mjs` and `<verify skill folder>/scripts/report.mjs`', 'the model sees the skill\'s folder and runs the installed scripts', 'a headless run (`copilot -p`) is denied running a file outside the project unless it allows the plugin\'s folder with `--add-dir <plugin folder>`', 'Per Copilot\'s docs, an interactive session asks']) assert.ok(gap.why.includes(phrase), `gap lacks: ${phrase}`)
  const paths = cap.mapping.lines.find(l => l.startsWith('- **Script paths.**'))
  for (const phrase of ['start a headless run with `--add-dir <plugin folder>`', 'never run a project script of the same name or write your own']) assert.ok(paths.includes(phrase), `mapping lacks: ${phrase}`)
})

test('screenshot gaps: Copilot and Codex each list what they lose of screenshot evidence, in their host doc block', () => {
  const readme = readFileSync(join(ROOT, 'docs/hosts.md'), 'utf8')
  // Copilot: proven live, but headless needs --add-dir; Codex: proven live, but its workspace-write sandbox kills Chromium
  for (const [host, id, says] of [
    ['copilot', 'capture-path-outside-project', /--add-dir <plugin folder>/],
    ['codex', 'capture-sandbox', /workspace-write[\s\S]*could not start[\s\S]*--dangerously-bypass-approvals-and-sandbox[\s\S]*outside the workspace-write sandbox \(with Codex's approval, or a full-access sandbox/],
  ]) {
    // only what the runs showed: no claim that flags were tried or that Codex asks for approval
    assert.doesNotMatch(loadCapability(ROOT, host).gaps.find(g => g.id === id).why, /tried at stage|Codex asks|Interactively it asks once/)
    const cap = loadCapability(ROOT, host)
    const gap = cap.gaps.find(g => g.id === id)
    assert.ok(gap, `${host} lacks the ${id} gap`)
    assert.match(gap.why, says)
    assert.ok(readmeBlock(readme, cap).includes(`- **${gap.what}.** ${gap.why}`), `${host}'s README block lacks the screenshot gap`)
  }
  assert.ok(!loadCapability(ROOT, 'codex').gaps.some(g => g.id === 'capture-path-unproven'), 'codex still calls the capture path unproven')
})

test('a generated script with a #! line is written executable, kept so on rebuild, and --check reports one that is not', { skip: process.platform === 'win32' }, () => {
  const out = temp()
  assert.equal(build('--out', out).status, 0)
  const capture = join(out, 'plugins/jbit-copilot/skills/verify/scripts/capture.mjs')
  assert.ok(statSync(capture).mode & 0o100, 'capture.mjs is not executable')
  const plain = join(out, 'plugins/jbit-copilot/plugin.json')
  assert.equal(statSync(plain).mode & 0o111, 0, 'plugin.json is executable')
  chmodSync(capture, 0o644)
  const r = build('--out', out, '--check')
  assert.equal(r.status, 1)
  assert.match(r.stderr, /mode: plugins\/jbit-copilot\/skills\/verify\/scripts\/capture\.mjs/)
  assert.equal(build('--out', out).status, 0)
  assert.ok(statSync(capture).mode & 0o100, 'a rebuild leaves capture.mjs not executable')
  assert.equal(build('--out', out, '--check').status, 0)
})

// ---- antigravity: a native agy plugin, installed by path ----

function agSources() {
  const dir = temp('jbit-build-ag-src-')
  for (const p of ['plugins/jbit/.claude-plugin/plugin.json', 'plugins/jbit/LICENSE', 'plugins/jbit/skills', 'plugins/jbit/hooks', 'hosts/core', 'hosts/antigravity', 'hosts/copilot/map.mjs', 'docs/hosts.md']) {
    cpSync(join(ROOT, p), join(dir, p), { recursive: true, filter: s => !s.endsWith('.test.mjs') && !s.includes('/spike') && !s.includes('/fixtures') })
  }
  return dir
}
const ag = (...args) => spawnSync(process.execPath, [BUILD, 'antigravity', ...args], { encoding: 'utf8', timeout: 60000 })
const AG = 'plugins/jbit-antigravity'
const AG_EVENTS = ['PostInvocation', 'PostToolUse', 'PreInvocation', 'PreToolUse', 'SessionStart', 'Stop']

test('antigravity: root plugin.json named jbit at the source version, root hooks.json, rules/AGENTS.md, no marketplace and no Claude layout', () => {
  const { files } = generate({ src: ROOT, host: 'antigravity' })
  const src = JSON.parse(readFileSync(join(ROOT, 'plugins/jbit/.claude-plugin/plugin.json'), 'utf8'))
  const manifest = JSON.parse(files.get(`${AG}/plugin.json`))
  assert.equal(manifest.name, 'jbit')
  assert.equal(manifest.version, src.version)
  assert.equal(manifest.$schema, 'https://antigravity.google/schemas/v1/plugin.json')
  for (const f of ['hooks.json', 'rules/AGENTS.md', 'LICENSE', 'GENERATED.json', 'scripts/hook.mjs', 'scripts/handler.mjs', 'scripts/map.mjs', 'scripts/package.json', 'skills/verify/scripts/capture.mjs', 'skills/verify/scripts/report.mjs']) {
    assert.ok(files.has(`${AG}/${f}`), `missing ${f}`)
  }
  // agy doesn't load these in a native plugin; a root AGENTS.md is ignored, a marketplace isn't used (install by path)
  for (const f of [...files.keys()]) {
    assert.ok(f.startsWith(`${AG}/`) || f === 'docs/hosts.md', `${f} is written outside the package and the host doc's gap list`)
    assert.doesNotMatch(f, new RegExp(`^${AG}/(hooks/hooks\\.json|AGENTS\\.md|GEMINI\\.md|\\.claude-plugin/|\\.antigravity-plugin/|commands/)`))
  }
  const rules = files.get(`${AG}/rules/AGENTS.md`)
  assert.match(rules, /read that file/)
  assert.match(rules, /`CLAUDE\.md`/)
  assert.match(rules, /`\/jbit:<name>`/)
})

test('antigravity: hooks.json names one jbit hook with all six events, tool events in "*" groups, 30 s timeouts, commands that run shipped scripts', () => {
  const { files } = generate({ src: ROOT, host: 'antigravity' })
  const hooks = JSON.parse(files.get(`${AG}/hooks.json`))
  assert.deepEqual(Object.keys(hooks), ['jbit'])
  assert.deepEqual(Object.keys(hooks.jbit).sort(), AG_EVENTS)
  for (const e of AG_EVENTS) {
    let handlers = hooks.jbit[e]
    assert.equal(handlers.length, 1)
    if (e === 'PreToolUse' || e === 'PostToolUse') {
      assert.equal(handlers[0].matcher, '*')
      handlers = handlers[0].hooks
    } else assert.equal(handlers[0].matcher, undefined)
    assert.equal(handlers.length, 1)
    const [h] = handlers
    assert.deepEqual(Object.keys(h).sort(), ['command', 'timeout', 'type'])
    assert.equal(h.type, 'command')
    assert.equal(h.timeout, 30)
    const m = /^node \.\/(\S+) (\w+)$/.exec(h.command)
    assert.ok(m, `${e}: ${h.command} isn't node ./<script> <Event>`)
    assert.equal(m[2], e)
    assert.ok(files.has(`${AG}/${m[1]}`), `${e}: ${m[1]} isn't in the package`)
    assert.doesNotMatch(h.command, /\$/)
  }
})

test('antigravity: skills have no ${ left, invoke as /jbit:<name>, reach the capture script by the skill folder, and carry one mapping section', () => {
  const { files, cap } = generate({ src: ROOT, host: 'antigravity' })
  const names = readdirSync(join(ROOT, 'plugins/jbit/skills')).filter(n => statSync(join(ROOT, 'plugins/jbit/skills', n)).isDirectory()).sort()
  const skills = [...files].filter(([f]) => f.startsWith(`${AG}/skills/`) && f.endsWith('/SKILL.md'))
  assert.equal(skills.length, names.length)
  for (const [file, text] of skills) {
    assert.ok(!text.includes('${'), `${file} still has a \${ variable`)
    assert.equal(text.split(`\n${cap.mapping.heading}\n`).length, 2, `${file}: not exactly one mapping section`)
    assert.doesNotMatch(text, /\$jbit:/, `${file} uses the Codex $jbit: form`)
    assert.doesNotMatch(text, /node "scripts\//)
  }
  assert.match(files.get(`${AG}/skills/autopilot/SKILL.md`), /\/jbit:autopilot/)
  assert.match(files.get(`${AG}/skills/verify/SKILL.md`), /`node "<this skill's folder>\/scripts\/capture\.mjs"` \(the `scripts\/capture\.mjs` in this skill's folder/)
  for (const s of ['stage', 'fix']) {
    assert.match(files.get(`${AG}/skills/${s}/SKILL.md`), /node "<verify skill folder>\/scripts\/capture\.mjs" shot .{0,120}the `scripts\/capture\.mjs` in the verify skill's folder/)
  }
  assert.doesNotMatch(files.get(`${AG}/skills/verify/SKILL.md`), /use the host's own browser tools/)
  // screenshots come only from the capture script on Antigravity: the host's browser tools are named only as no fallback
  for (const s of names) {
    const text = files.get(`${AG}/skills/${s}/SKILL.md`).replace(/the host's browser tools aren't a fallback/g, '')
    assert.doesNotMatch(text, /browser tools/, `skills/${s}/SKILL.md offers the host's browser tools as a source`)
  }
  assert.equal(files.get(`${AG}/skills/verify/scripts/capture.mjs`), readFileSync(join(ROOT, 'plugins/jbit/skills/verify/scripts/capture.mjs'), 'utf8'))
  assert.equal(files.get(`${AG}/skills/verify/scripts/report.mjs`), readFileSync(join(ROOT, 'plugins/jbit/skills/verify/scripts/report.mjs'), 'utf8'), 'report.mjs isn\'t copied unchanged')
  assert.match(files.get(`${AG}/skills/verify/SKILL.md`), /`node "<this skill's folder>\/scripts\/report\.mjs" stage docs\/evidence\/stage-<n>`[\s\S]*`node "<this skill's folder>\/scripts\/report\.mjs" plan`/)
  assert.match(files.get(`${AG}/skills/stage/SKILL.md`), /`node "<verify skill folder>\/scripts\/report\.mjs" stage docs\/evidence\/stage-<n>`[\s\S]*`node "<verify skill folder>\/scripts\/report\.mjs" plan`/)
})

test('antigravity leak check: the output has none, and a Claude-only name planted in the rules or a skill fails the build', () => {
  const { files, cap } = generate({ src: ROOT, host: 'antigravity' })
  assert.deepEqual(findLeaks(files, cap), [])
  assert.ok(cap.leakTerms.includes('\\$\\{'))
  const planted = new Map([
    [`${AG}/rules/AGENTS.md`, 'use the Skill tool'],
    [`${AG}/skills/x/SKILL.md`, `run \${CLAUDE_SKILL_DIR}/x\n${cap.mapping.heading}\nClaude WebFetch`],
  ])
  const leaks = findLeaks(planted, cap)
  assert.ok(leaks.some(l => l.file.endsWith('rules/AGENTS.md') && l.term === 'Skill tool'))
  assert.ok(leaks.some(l => l.file.endsWith('SKILL.md') && l.line === 1))
  assert.ok(!leaks.some(l => l.line > 1 && l.file.endsWith('SKILL.md')), 'a name inside the mapping section was flagged')
  // the build itself refuses a leak: a skill source that keeps a variable no substitution rewrites
  const src = agSources()
  appendFileSync(join(src, 'plugins/jbit/skills/plan/SKILL.md'), '\nRun `${CLAUDE_PLUGIN_ROOT}/x`.\n')
  const r = ag('--src', src, '--out', temp())
  assert.equal(r.status, 1)
  assert.match(r.stderr, /leak: plugins\/jbit-antigravity\/skills\/plan\/(SKILL|continued)\.md:\d+ CLAUDE_PLUGIN_ROOT/)
})

test('antigravity: building twice gives identical bytes, and the second run writes nothing', () => {
  const src = agSources()
  const out = temp()
  assert.equal(ag('--src', src, '--out', out).status, 0)
  const first = snapshot(out)
  const r = ag('--src', src, '--out', out)
  assert.equal(r.status, 0)
  assert.match(r.stdout, /wrote 0, removed 0/)
  assert.deepEqual(snapshot(out), first)
  assert.deepEqual(readdirSync(out), ['docs', 'plugins'])
})

for (const [what, change] of [
  ['a skill', src => appendFileSync(join(src, 'plugins/jbit/skills/plan/SKILL.md'), '\nA new line.\n')],
  ['the hook adapter', src => appendFileSync(join(src, 'hosts/antigravity/map.mjs'), '\n// changed\n')],
  ['the shared core', src => appendFileSync(join(src, 'hosts/core/engine.mjs'), '\n// changed\n')],
  ['the rules in capability.json', src => {
    const p = join(src, 'hosts/antigravity/capability.json')
    const cap = JSON.parse(readFileSync(p, 'utf8'))
    cap.rules.lines.push('- One more rule.')
    writeFileSync(p, JSON.stringify(cap, null, 2))
  }],
]) {
  test(`antigravity drift: --check fails when ${what} changed, and passes after a rebuild`, () => {
    const src = agSources()
    const out = temp()
    assert.equal(ag('--src', src, '--out', out).status, 0)
    assert.equal(ag('--src', src, '--out', out, '--check').status, 0)
    change(src)
    const r = ag('--src', src, '--out', out, '--check')
    assert.equal(r.status, 1)
    assert.match(r.stderr, /drift: plugins\/jbit-antigravity or the docs\/hosts\.md gap list lags its sources; run node hosts\/build\.mjs antigravity/)
    assert.equal(ag('--src', src, '--out', out).status, 0)
    const again = ag('--src', src, '--out', out, '--check')
    assert.equal(again.status, 0, again.stderr)
  })
}

test('antigravity drift: a stray file or a hand-edited hooks.json fails --check', () => {
  const src = agSources()
  const out = temp()
  assert.equal(ag('--src', src, '--out', out).status, 0)
  writeFileSync(join(out, AG, 'AGENTS.md'), 'stray\n')
  assert.match(ag('--src', src, '--out', out, '--check').stderr, /extra: plugins\/jbit-antigravity\/AGENTS\.md/)
  assert.equal(ag('--src', src, '--out', out).status, 0)
  appendFileSync(join(out, AG, 'hooks.json'), ' ')
  const r = ag('--src', src, '--out', out, '--check')
  assert.equal(r.status, 1)
  assert.match(r.stderr, /differs: plugins\/jbit-antigravity\/hooks\.json/)
})

test('antigravity: the committed package is current: --check passes on the repo', () => {
  const r = ag('--check')
  assert.equal(r.status, 0, r.stderr)
})

test('antigravity: the generated hook, run from the package folder as agy runs it, answers every PreToolUse explicitly', () => {
  const src = agSources()
  const out = temp()
  assert.equal(ag('--src', src, '--out', out).status, 0)
  const pkg = join(out, AG)
  const run = (input, event = 'PreToolUse') => spawnSync(process.execPath, ['./scripts/hook.mjs', event], { cwd: pkg, input, encoding: 'utf8', timeout: 30000, env: { ...process.env, HOME: temp('jbit-ag-home-') } })
  const fixture = name => readFileSync(join(HOSTS, 'antigravity/fixtures', `${name}.json`), 'utf8')
  const allow = run(fixture('PreToolUse-1'))
  assert.equal(allow.status, 0)
  assert.deepEqual(JSON.parse(allow.stdout), { decision: 'allow' })
  const bad = run('{bad')
  assert.equal(bad.status, 0)
  assert.equal(JSON.parse(bad.stdout).decision, 'deny')
})

test('antigravity: a skill body over agy\'s 24000-byte load limit is cut at a ## heading into continued.md, pointed to at its top and at the cut', () => {
  const { files, cap } = generate({ src: ROOT, host: 'antigravity' })
  const body = text => text.slice(/^---\n[\s\S]*?\n---\n/.exec(text)[0].length)
  for (const [f, text] of files) {
    if (f.endsWith('/SKILL.md')) assert.ok(Buffer.byteLength(body(text)) <= cap.skillBody.limit, `${f} body is over ${cap.skillBody.limit} bytes`)
  }
  const plan = files.get(`${AG}/skills/plan/SKILL.md`)
  const rest = files.get(`${AG}/skills/plan/continued.md`)
  assert.ok(rest, 'plan has no continued.md')
  assert.match(rest, /^## /)
  assert.equal(plan.split('This skill continues in `continued.md`').length, 3)
  assert.match(body(plan), /^> \*\*This skill continues in `continued\.md`/)
  // nothing lost: every section of the source is in exactly one of the two, in order
  const heads = t => [...t.matchAll(/^## (.+)$/gm)].map(m => m[1])
  const src = readFileSync(join(ROOT, 'plugins/jbit/skills/plan/SKILL.md'), 'utf8')
  const kept = plan.slice(0, plan.indexOf(`\n${cap.mapping.heading}\n`))
  assert.deepEqual([...heads(kept), ...heads(rest)], heads(src))
  assert.ok(Buffer.byteLength(kept) + Buffer.byteLength(rest) > Buffer.byteLength(src))
  // a skill that fits isn't touched
  assert.ok(![...files.keys()].some(f => f.endsWith('continued.md') && !f.includes('/plan/')))
})

// ---- grok ----

/** A copy of everything the Grok build reads. */
function grokSources() {
  const dir = temp('jbit-build-grok-src-')
  for (const p of ['plugins/jbit/.claude-plugin/plugin.json', 'plugins/jbit/LICENSE', 'plugins/jbit/skills', 'plugins/jbit/hooks', 'hosts/core', 'hosts/grok', 'hosts/copilot/map.mjs', 'docs/hosts.md']) {
    cpSync(join(ROOT, p), join(dir, p), { recursive: true, filter: s => !s.endsWith('.test.mjs') && !s.includes('/spike') })
  }
  return dir
}
const gk = (...args) => spawnSync(process.execPath, [BUILD, 'grok', ...args], { encoding: 'utf8', timeout: 60000 })
const GK = 'plugins/jbit-grok'
const GK_EVENTS = ['PostToolUse', 'PreToolUse', 'Stop', 'SubagentStart', 'UserPromptSubmit']
const editGrokCap = (src, change) => {
  const p = join(src, 'hosts/grok/capability.json')
  const cap = JSON.parse(readFileSync(p, 'utf8'))
  change(cap)
  writeFileSync(p, JSON.stringify(cap, null, 2))
}

test('grok: .claude-plugin/plugin.json named jbit-grok at the source version, rules/jbit.md, skills, capture and report scripts, no marketplace', () => {
  const { files } = generate({ src: ROOT, host: 'grok' })
  const src = JSON.parse(readFileSync(join(ROOT, 'plugins/jbit/.claude-plugin/plugin.json'), 'utf8'))
  const manifest = JSON.parse(files.get(`${GK}/.claude-plugin/plugin.json`))
  assert.equal(manifest.name, 'jbit-grok')
  assert.equal(manifest.version, src.version)
  assert.equal(manifest.skills, './skills/')
  for (const f of ['hooks/hooks.json', 'rules/jbit.md', 'LICENSE', 'GENERATED.json', 'scripts/hook.mjs', 'scripts/handler.mjs', 'scripts/map.mjs', 'scripts/copilot/map.mjs', 'scripts/core/engine.mjs', 'scripts/package.json', 'skills/verify/scripts/capture.mjs', 'skills/verify/scripts/report.mjs']) {
    assert.ok(files.has(`${GK}/${f}`), `missing ${f}`)
  }
  for (const f of files.keys()) assert.ok(f.startsWith(`${GK}/`) || f === 'docs/hosts.md', `${f} is written outside the package and the host doc's gap list`)
  const names = readdirSync(join(ROOT, 'plugins/jbit/skills')).filter(n => existsSkill(n)).sort()
  assert.deepEqual([...files.keys()].filter(f => /^plugins\/jbit-grok\/skills\/[^/]+\/SKILL\.md$/.test(f)).map(f => f.split('/')[3]), names)
  assert.equal(files.get(`${GK}/skills/verify/scripts/capture.mjs`), readFileSync(join(ROOT, 'plugins/jbit/skills/verify/scripts/capture.mjs'), 'utf8'))
  assert.equal(files.get(`${GK}/skills/verify/scripts/report.mjs`), readFileSync(join(ROOT, 'plugins/jbit/skills/verify/scripts/report.mjs'), 'utf8'))
  // the rules point the model at the plan and CLAUDE.md, and name the skills the way Grok qualifies them
  const rules = files.get(`${GK}/rules/jbit.md`)
  assert.match(rules, /Read `docs\/PLAN\.md` first/)
  assert.match(rules, /Read `CLAUDE\.md`/)
  assert.match(rules, /`\/jbit-grok:<name>`/)
  assert.doesNotMatch(rules, /`\/jbit:/)
})
const existsSkill = n => {
  try {
    return statSync(join(ROOT, 'plugins/jbit/skills', n, 'SKILL.md')).isFile()
  } catch {
    return false
  }
}

test('grok: hooks.json runs the shipped hook on five events with no matcher, a timeout above 5 s, and failClosed on every event that can deny', () => {
  const { files, cap } = generate({ src: ROOT, host: 'grok' })
  const { hooks, ...rest } = JSON.parse(files.get(`${GK}/hooks/hooks.json`))
  assert.deepEqual(rest, {})
  assert.deepEqual(Object.keys(hooks).sort(), GK_EVENTS)
  assert.ok(cap.hooks.failClosed.includes('PreToolUse'), 'PreToolUse, the event that denies tool calls, must fail closed')
  for (const e of GK_EVENTS) {
    assert.equal(hooks[e].length, 1)
    const [group] = hooks[e]
    assert.deepEqual(Object.keys(group), ['hooks'], `${e} has a matcher or another key`)
    assert.equal(group.hooks.length, 1)
    const [h] = group.hooks
    assert.equal(h.type, 'command')
    assert.ok(h.timeout > 5, `${e}: timeout ${h.timeout} isn't above Grok's 5 s default`)
    assert.equal(h.command, `node "\${GROK_PLUGIN_ROOT}/scripts/hook.mjs" ${e}`)
    assert.equal(h.failClosed, cap.hooks.failClosed.includes(e) ? true : undefined, `${e}: failClosed`)
  }
  assert.ok(files.has(`${GK}/scripts/hook.mjs`))
})

test('grok: hooks.failClosed naming an event hooks.json doesn\'t run, or set on another format, fails the build', () => {
  const src = grokSources()
  editGrokCap(src, cap => cap.hooks.failClosed.push('SessionStart'))
  const r = gk('--src', src, '--out', temp())
  assert.equal(r.status, 1)
  assert.match(r.stderr, /hooks\.failClosed names events hooks\.json doesn't run: SessionStart/)
  const ag = agSources()
  const p = join(ag, 'hosts/antigravity/capability.json')
  const cap = JSON.parse(readFileSync(p, 'utf8'))
  cap.hooks.failClosed = ['PreToolUse']
  writeFileSync(p, JSON.stringify(cap, null, 2))
  const r2 = spawnSync(process.execPath, [BUILD, 'antigravity', '--src', ag, '--out', temp()], { encoding: 'utf8', timeout: 60000 })
  assert.equal(r2.status, 1)
  assert.match(r2.stderr, /hooks\.failClosed is only read by the grok format, not antigravity/)
})

test('grok: skills have no ${ left, carry one "On Grok Build" section, and reach the capture script by the skill folder', () => {
  const { files, cap } = generate({ src: ROOT, host: 'grok' })
  for (const [file, text] of files) {
    if (!file.startsWith(`${GK}/skills/`) || !file.endsWith('/SKILL.md')) continue
    assert.ok(!text.includes('${'), `${file} still has a \${ variable`)
    assert.equal(text.split(`\n${cap.mapping.heading}\n`).length, 2, `${file}: not exactly one mapping section`)
  }
  assert.match(files.get(`${GK}/skills/verify/SKILL.md`), /`node "<this skill's folder>\/scripts\/capture\.mjs"`/)
  assert.match(files.get(`${GK}/skills/stage/SKILL.md`), /node "<verify skill folder>\/scripts\/capture\.mjs" shot/)
})

test('grok leak check: the output has none (the hook command\'s own ${GROK_PLUGIN_ROOT} included), and a Claude-only name planted in the rules, a skill or hooks.json fails', () => {
  const { files, cap } = generate({ src: ROOT, host: 'grok' })
  assert.deepEqual(findLeaks(files, cap), [])
  const planted = new Map([
    [`${GK}/rules/jbit.md`, 'use the Skill tool'],
    [`${GK}/hooks/hooks.json`, '"command": "node \\"${CLAUDE_PLUGIN_ROOT}/x\\""'],
  ])
  const leaks = findLeaks(planted, cap)
  assert.ok(leaks.some(l => l.file.endsWith('rules/jbit.md') && l.term === 'Skill tool'))
  assert.ok(leaks.some(l => l.file.endsWith('hooks/hooks.json') && l.term === 'CLAUDE_PLUGIN_ROOT'))
  const src = grokSources()
  appendFileSync(join(src, 'plugins/jbit/skills/plan/SKILL.md'), '\nRun `${CLAUDE_PLUGIN_ROOT}/x`.\n')
  const r = gk('--src', src, '--out', temp())
  assert.equal(r.status, 1)
  assert.match(r.stderr, /leak: plugins\/jbit-grok\/skills\/plan\/SKILL\.md:\d+ CLAUDE_PLUGIN_ROOT/)
})

test('grok: building twice gives identical bytes, and the second run writes nothing', () => {
  const src = grokSources()
  const out = temp()
  assert.equal(gk('--src', src, '--out', out).status, 0)
  const first = snapshot(out)
  const r = gk('--src', src, '--out', out)
  assert.equal(r.status, 0)
  assert.match(r.stdout, /wrote 0, removed 0/)
  assert.deepEqual(snapshot(out), first)
  assert.deepEqual(readdirSync(out), ['docs', 'plugins'])
})

for (const [what, change] of [
  ['a skill', src => appendFileSync(join(src, 'plugins/jbit/skills/plan/SKILL.md'), '\nA new line.\n')],
  ['the capture script', src => appendFileSync(join(src, 'plugins/jbit/skills/verify/scripts/capture.mjs'), '\n// changed\n')],
  ['the hook adapter', src => appendFileSync(join(src, 'hosts/grok/handler.mjs'), '\n// changed\n')],
  ['the shared core', src => appendFileSync(join(src, 'hosts/core/engine.mjs'), '\n// changed\n')],
  ['the Copilot map it imports', src => appendFileSync(join(src, 'hosts/copilot/map.mjs'), '\n// changed\n')],
  ['the rules in capability.json', src => editGrokCap(src, cap => cap.rules.lines.push('- One more rule.'))],
  ['failClosed in capability.json', src => editGrokCap(src, cap => cap.hooks.failClosed.push('UserPromptSubmit'))],
  ['a gap in capability.json', src => editGrokCap(src, cap => (cap.gaps[0].why += ' More.'))],
]) {
  test(`grok drift: --check fails when ${what} changed, and passes after a rebuild`, () => {
    const src = grokSources()
    const out = temp()
    assert.equal(gk('--src', src, '--out', out).status, 0)
    assert.equal(gk('--src', src, '--out', out, '--check').status, 0)
    change(src)
    const r = gk('--src', src, '--out', out, '--check')
    assert.equal(r.status, 1)
    assert.match(r.stderr, /drift: plugins\/jbit-grok or the docs\/hosts\.md gap list lags its sources; run node hosts\/build\.mjs grok/)
    assert.equal(gk('--src', src, '--out', out).status, 0)
    const again = gk('--src', src, '--out', out, '--check')
    assert.equal(again.status, 0, again.stderr)
  })
}

test('grok drift: a stray file, a deleted rules file or a hand-edited hooks.json fails --check', () => {
  const src = grokSources()
  const out = temp()
  assert.equal(gk('--src', src, '--out', out).status, 0)
  writeFileSync(join(out, GK, 'AGENTS.md'), 'stray\n')
  assert.match(gk('--src', src, '--out', out, '--check').stderr, /extra: plugins\/jbit-grok\/AGENTS\.md/)
  assert.equal(gk('--src', src, '--out', out).status, 0)
  rmSync(join(out, GK, 'rules/jbit.md'))
  assert.match(gk('--src', src, '--out', out, '--check').stderr, /missing: plugins\/jbit-grok\/rules\/jbit\.md/)
  assert.equal(gk('--src', src, '--out', out).status, 0)
  writeFileSync(join(out, GK, 'hooks/hooks.json'), readFileSync(join(out, GK, 'hooks/hooks.json'), 'utf8').replace('"failClosed": true', '"failClosed": false'))
  const r = gk('--src', src, '--out', out, '--check')
  assert.equal(r.status, 1)
  assert.match(r.stderr, /differs: plugins\/jbit-grok\/hooks\/hooks\.json/)
})

test('grok: the committed package is current: --check passes on the repo', () => {
  const r = gk('--check')
  assert.equal(r.status, 0, r.stderr)
})

test('grok: the generated hook, run as Grok runs it (by ${GROK_PLUGIN_ROOT}, cwd the project), answers PreToolUse explicitly, a bad input with a deny', () => {
  const src = grokSources()
  const out = temp()
  assert.equal(gk('--src', src, '--out', out).status, 0)
  const pkg = join(out, GK)
  const project = temp('jbit-grok-proj-')
  const home = temp('jbit-grok-home-')
  const env = { ...process.env, HOME: home, GROK_PLUGIN_ROOT: pkg, GROK_PLUGIN_DATA: temp('jbit-grok-data-') }
  const run = input => spawnSync(process.execPath, [join(pkg, 'scripts/hook.mjs'), 'PreToolUse'], { cwd: project, input, encoding: 'utf8', timeout: 30000, env })
  const fixture = readFileSync(join(HOSTS, 'grok/spike/PreToolUse-read.json'), 'utf8').replaceAll('$SCRATCH/compat-proj', project).replaceAll('$SCRATCH/proj', project).replaceAll('$HOME', home)
  const allow = run(JSON.stringify(JSON.parse(fixture).payload))
  assert.equal(allow.status, 0, allow.stderr)
  assert.deepEqual(JSON.parse(allow.stdout), { decision: 'allow' })
  const bad = run('{bad')
  assert.equal(bad.status, 0)
  assert.equal(JSON.parse(bad.stdout).decision, 'deny')
})
