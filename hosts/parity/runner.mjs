// Parity runner: plays the shared scenarios (scenarios.mjs) through a host adapter and judges each answer.
// Pure JS, no Node built-ins, so the Claude test kit (claude.test.ts) can load it as well as a Node runner.
//
// Scenario  { name, fixture, steps }
//   fixture { committed: {path: text}   files in HEAD (and the working tree), paths relative to the project root
//             staged?:   {path: text|null}  changes `git add`ed on top of HEAD (null = deleted); the working tree matches the index
//             worktrees?: [{path, branch?}]   linked worktrees at HEAD, paths relative to the project root; on a new branch, or detached
//             branches?: {name: 'merged'|'unmerged'}  branches at HEAD, or one commit past it }
// Step      { kind: 'prompt', text, fromUser }                   a prompt (fromUser false = sent by a plugin, not the user)
//           { kind: 'tool', tool: 'Bash'|'Edit'|'Write'|'Agent'|'Skill', input }
//               Bash {command} · Edit {path, old, new} · Write {path, content} · Agent {description, prompt} · Skill {skill, args}
//               (paths relative to the project root; the adapter makes them absolute and names the tool as its host does)
//           { kind: 'stop' }                                     the agent's turn ends
//           { kind: 'file', path, text }                         a file the session writes outside any tool the hook sees
//                                                                (a build's output, a log): put in the working tree only
//           any step may carry `expect`, judged against the answer to that step
// Outcome   { kind: 'allow' }                                    let through, nothing added
//           { kind: 'deny', reason }                             a tool call refused (Copilot: permissionDecision "deny")
//           { kind: 'block', reason }                            a turn end kept going (Claude: autopilot's carry-on prompt;
//                                                                Copilot: agentStop {"decision":"block"})
//           { kind: 'context', text }                            a prompt's added context (Claude: the jbit:plan section and
//                                                                the prompt's context entries; Copilot: modifiedTransformedPrompt)
//           a stop's outcome may carry `notice`: what the host told the person at the turn end (Claude: `ui.notify`)
// Expect    { kind, has?: string[], lacks?: string[] }           kind must match; `has` phrases appear in reason/text, `lacks` don't
//           a stop's expect may carry `notice: { has?, lacks? }`, the end-of-turn notice, judged where the host shows
//           it: an adapter with `noticeAt: 'stop'` (Claude) in the stop's `notice`; any other in the context of the
//           scenario's next prompt, which the hook carries it into (a command host's Stop answer reaches the agent only)
//
// Adapter   { name, noticeAt?: 'stop' | 'next prompt', open(scenario) -> Promise<Session> }
// Session   { step(step) -> Promise<Outcome>, close?() -> Promise<void> }
//   open materialises the fixture (makeRepo in fixture.mjs builds a real git repo for a command hook) and starts a session;
//   step turns a host-neutral step into the host's event and its answer back into an Outcome.

import { SCENARIOS } from './scenarios.mjs'

/** Problems with `outcome` against `expect`; empty when it passes. */
export function judge(expect, outcome) {
  if (!outcome || outcome.kind !== expect.kind) return [`expected ${expect.kind}, got ${outcome?.kind}: ${JSON.stringify(outcome?.reason ?? outcome?.text ?? '').slice(0, 400)}`]
  const said = outcome.reason ?? outcome.text ?? ''
  return [
    ...(expect.has ?? []).filter(p => !said.includes(p)).map(p => `missing "${p}" in: ${said.slice(0, 400)}`),
    ...(expect.lacks ?? []).filter(p => said.includes(p)).map(p => `should not contain "${p.slice(0, 12)}…"`),
  ]
}

/** Problems with a notice's text against `{ has, lacks }`; empty when it passes. */
function judgeNotice(expect, text = '') {
  const said = text ?? ''
  return [
    ...(expect.has ?? []).filter(p => !said.includes(p)).map(p => `missing "${p}" in: ${said.slice(0, 400)}`),
    ...(expect.lacks ?? []).filter(p => said.includes(p)).map(p => `should not contain "${p.slice(0, 40)}" in: ${said.slice(0, 400)}`),
  ]
}

/** Plays one scenario through `adapter`: { name, ok, problems }. */
export async function runScenario(adapter, scenario) {
  const problems = []
  const session = await adapter.open(scenario)
  const atStop = adapter.noticeAt === 'stop'
  /** A turn end's notice expectation waiting for the next prompt, with the stop's step number. */
  let pending
  try {
    for (const [i, step] of scenario.steps.entries()) {
      let outcome
      try {
        outcome = await session.step(step)
      } catch (err) {
        outcome = { kind: 'error', reason: String(err?.stack ?? err) }
      }
      const at = `step ${i + 1} (${step.kind}${step.tool ? ' ' + step.tool : ''})`
      if (step.expect) problems.push(...judge(step.expect, outcome).map(p => `${at}: ${p}`))
      if (step.kind === 'prompt' && pending) {
        problems.push(...judgeNotice(pending.notice, outcome?.text).map(p => `${at}, the notice of step ${pending.step}'s turn end: ${p}`))
        pending = undefined
      }
      if (step.kind === 'stop' && step.expect?.notice) {
        if (atStop) problems.push(...judgeNotice(step.expect.notice, outcome?.notice).map(p => `${at}, its notice: ${p}`))
        else pending = { notice: step.expect.notice, step: i + 1 }
      }
    }
    if (pending) problems.push(`step ${pending.step}'s notice expectation has no later prompt to show in`)
  } finally {
    await session.close?.()
  }
  return { name: scenario.name, ok: problems.length === 0, problems }
}

/** Plays every scenario through `adapter`, one after another. */
export async function runScenarios(adapter, scenarios = SCENARIOS) {
  const list = scenarios
  const results = []
  for (const s of list) results.push(await runScenario(adapter, s))
  return results
}

// ---- an in-memory repo, for hosts whose engine is mocked (the Claude test kit) ----

const lines = text => {
  if (text === undefined || text === null || text === '') return []
  const l = text.split('\n')
  if (l.at(-1) === '') l.pop()
  return l
}
const range = (start, count) => (count === 1 ? `${start}` : `${start},${count}`)

/** A `git diff -U0` of one file, `before`/`after` undefined or null for a file that isn't there. */
export function fileDiff(path, before, after) {
  const a = lines(before)
  const b = lines(after)
  const head = [`diff --git a/${path} b/${path}`]
  if (before == null) head.push('new file mode 100644', '--- /dev/null', `+++ b/${path}`)
  else if (after == null) head.push('deleted file mode 100644', `--- a/${path}`, '+++ /dev/null')
  else head.push(`--- a/${path}`, `+++ b/${path}`)
  // longest common subsequence, then runs of changes become -U0 hunks
  const n = a.length
  const m = b.length
  const L = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0))
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = a[i] === b[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1])
  const hunks = []
  let i = 0
  let j = 0
  while (i < n || j < m) {
    if (i < n && j < m && a[i] === b[j]) {
      i++
      j++
      continue
    }
    const oi = i
    const oj = j
    while ((i < n || j < m) && !(i < n && j < m && a[i] === b[j])) {
      if (j < m && (i >= n || L[i][j + 1] >= L[i + 1][j])) j++
      else i++
    }
    const oc = i - oi
    const nc = j - oj
    hunks.push(`@@ -${range(oc ? oi + 1 : oi, oc)} +${range(nc ? oj + 1 : oj, nc)} @@`, ...a.slice(oi, i).map(l => `-${l}`), ...b.slice(oj, j).map(l => `+${l}`))
  }
  return hunks.length ? [...head, ...hunks].join('\n') : ''
}

const HEAD = '0000000000000000000000000000000000000001'

/** The fixture as three trees (HEAD, index, working tree) and the git answers a hook asks for. */
export function memoryRepo(fixture) {
  const committed = { ...fixture.committed }
  const index = { ...committed }
  for (const [p, t] of Object.entries(fixture.staged ?? {})) {
    if (t === null) delete index[p]
    else index[p] = t
  }
  const worktree = { ...index }
  const diffOf = (from, to, only) =>
    [...new Set([...Object.keys(from), ...Object.keys(to)])]
      .filter(p => !only?.length || only.some(o => p === o || p.startsWith(o.replace(/\/$/, '') + '/')))
      .sort()
      .map(p => (from[p] === to[p] ? '' : fileDiff(p, from[p], to[p])))
      .filter(Boolean)
      .join('\n')
  /** Untracked working-tree paths matching a root `.gitignore` line (`*.log`, `name`, `dir/`), sorted. */
  const ignored = () => {
    const glob = g => new RegExp(`^${g.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '[^/]*').replace(/\?/g, '[^/]')}$`)
    const rules = String(worktree['.gitignore'] ?? '').split('\n').map(l => l.trim()).filter(l => l && !l.startsWith('#')).map(l => ({ dir: l.endsWith('/'), re: glob(l.replace(/\/$/, '')) }))
    const hit = p => {
      const parts = p.split('/')
      return rules.some(r => (r.dir ? parts.slice(0, -1) : parts).some(part => r.re.test(part)))
    }
    return Object.keys(worktree).filter(p => !(p in index) && hit(p)).sort()
  }
  /** Answers `git <args>` run at the repo root: { code, stdout, stderr }. */
  const git = argv => {
    // git's own options before the subcommand (`--no-optional-locks`, `-c key=value`) change nothing here
    const args = [...argv]
    while (args[0] === '-c' || String(args[0]).startsWith('--')) args.splice(0, args[0] === '-c' ? 2 : 1)
    const ok = stdout => ({ code: 0, stdout, stderr: '' })
    const paths = args.includes('--') ? args.slice(args.indexOf('--') + 1) : []
    switch (args[0]) {
      case 'rev-parse':
        if (args.includes('--show-toplevel')) return ok(`${ROOT}\n`)
        if (args.includes('--show-prefix')) return ok('\n')
        return ok(`${HEAD}\n`)
      case 'show': {
        // `HEAD:<path>` reads the commit, `:<path>` the index
        const [ref, path] = String(args[1]).split(':')
        const tree = ref ? committed : index
        return tree[path] === undefined ? { code: 128, stdout: '', stderr: `fatal: path '${path}' does not exist in '${ref || 'the index'}'` } : ok(tree[path])
      }
      case 'worktree':
        // `worktree list --porcelain -z`: the main worktree on main, then the fixture's, each at HEAD
        if (args[1] !== 'list') return ok('')
        return ok(
          [{ path: ROOT, branch: 'main' }, ...(fixture.worktrees ?? []).map(w => ({ ...w, path: `${ROOT}/${w.path}` }))]
            .map(w => [`worktree ${w.path}`, `HEAD ${HEAD}`, w.branch ? `branch refs/heads/${w.branch}` : 'detached', ''].map(f => `${f}\0`).join(''))
            .join(''),
        )
      case 'for-each-ref': {
        // the fixture's branches and its worktrees' (made at HEAD, so merged), under the patterns given; `--merged HEAD` keeps
        // the merged ones
        const all = { main: 'merged', ...Object.fromEntries((fixture.worktrees ?? []).filter(w => w.branch).map(w => [w.branch, 'merged'])), ...fixture.branches }
        const patterns = args.slice(1).filter(a => a.startsWith('refs/')).map(p => new RegExp(`^${p.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*')}`))
        const refs = Object.entries(all)
          .filter(([, m]) => !args.includes('--merged') || m === 'merged')
          .map(([b]) => `refs/heads/${b}`)
          .filter(r => !patterns.length || patterns.some(p => p.test(r)))
          .sort()
        return ok(refs.map(r => `${r}\n`).join(''))
      }
      case 'ls-files':
        // the untracked working-tree files the root `.gitignore` ignores, for `--others --ignored`; nothing else
        if (args.includes('--others') && args.includes('--ignored')) return ok(ignored().map(p => `${p}${args.includes('-z') ? '\0' : '\n'}`).join(''))
        return ok('')
      case 'diff':
        if (args.includes('--cached')) return ok(diffOf(committed, index, paths))
        if (args[1] === 'HEAD') return ok(diffOf(committed, worktree, paths))
        return ok(diffOf(index, worktree, paths))
      default:
        return ok('')
    }
  }
  return { committed, index, worktree, git }
}

/** Where a mocked session's project lives. */
export const ROOT = '/repo'
