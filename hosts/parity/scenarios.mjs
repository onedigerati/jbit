// Shared parity scenarios: host-neutral data run against the Claude hook (claude.test.ts) and each command hook
// (through runner.mjs's adapter interface). Shapes are documented at the top of runner.mjs.
//
// Expected phrases are what the Claude hook (plugins/jbit/hooks/register.ts) says today; a host that answers with other
// words fails parity, which is the point.

// fake credentials are assembled at run time so this file never trips a secret scanner itself
export const FAKE_KEYS = { GH: 'ghp_' + 'a1B2'.repeat(9), AWS: 'AKIA' + 'Q'.repeat(16) }

const STAGES = ['## Stages', '- [x] 1. Foundation — engine', '- [ ] 2. Share mode — viewer controls', '- [ ] 3. Polish — copy and layout']

/** A plan on stage 2 of 3, `## Now` carrying `lines` (Mode, Risk, Checks…). */
export const planOn2 = (...lines) => ['# Plan', '', '## Goal', 'Share boards read-only.', '', '## Now', 'Stage 2 of 3 · Share mode', ...lines, '', ...STAGES, ''].join('\n')

/** The same plan with stage 2 ticked in the stage list: what a closing commit stages. */
const closed = text => text.replace('- [ ] 2. Share mode', '- [x] 2. Share mode')

/** A verify report whose table has `rows` check rows. */
export const reportWith = rows =>
  ['# Stage 2 · Share mode — evidence', '', '| Check | Result | Evidence |', '|---|---|---|', ...Array.from({ length: rows }, (_, i) => `| check ${i + 1} | pass | out-${i + 1}.txt |`), '', 'Project checks: tests pass', ''].join('\n')

const REPORT = 'docs/evidence/stage-2/report.md'
const SHOT = 'docs/evidence/stage-2/shot-390-light.png'
/** A two-row report whose second row links a screenshot, with its `Screenshots:` line. */
const reportWithShot = () => reportWith(2).replace('| check 2 | pass | out-2.txt |', '| check 2 | pass | [390 light](shot-390-light.png) |') + 'Screenshots: shot-390-light.png shows the board read-only at 390px\n'
const VIDEO = 'docs/evidence/stage-2/drawer-390-light.webm'
const MP4 = 'docs/evidence/stage-2/drawer-1280-dark.mp4'
/** A two-row report whose second row links a video of the motion, as `capture.mjs record` names it. */
const reportWithVideo = (file = 'drawer-390-light.webm') => reportWith(2).replace('| check 2 | pass | out-2.txt |', `| check 2 | pass | [drawer](${file}) |`)
const RED = 'docs/evidence/stage-2/red-x.txt'
/** A two-row report whose second row is a `(proof: test, fail-first)` check linking `evidence` (a red file or not). */
const reportFailFirst = evidence => reportWith(2).replace('| check 2 | pass | out-2.txt |', `| controls work on touch (proof: test, fail-first) | pass | ${evidence} |`)
const TICKED = planOn2('Checks:', '- [x] link opens read-only', '- [x] controls work on touch')
const TICKED_MARKED = planOn2('Checks:', '- [x] link opens read-only', '- [x] controls work on touch (proof: test, fail-first)')
/** TICKED with its second check reworded, and `decisions` (dated lines) under a `## Decisions` heading. */
const reworded = (...decisions) => planOn2('Checks:', '- [x] link opens read-only', '- [x] controls work on a phone') + ['', '## Decisions', ...decisions, ''].join('\n')
const LOGGED = '- 2020-01-01 · Stage 2 check changed: "controls work on touch" → "controls work on a phone" — touch alone missed the layout'
const UNTICKED = planOn2('Checks:', '- [x] link opens read-only', '- [ ] controls work on touch')
const RISKY = planOn2('Risk: auth, user input', 'Mode: autopilot', 'Checks:', '- [ ] login works')
const DRIVING = planOn2('Mode: autopilot', 'Checks:', '- [ ] link opens read-only')
const LEFT_UNATTENDED = planOn2('Mode: autopilot — unattended', 'Checks:', '- [ ] link opens read-only')

const user = text => ({ kind: 'prompt', text, fromUser: true })
const commit = message => ({ kind: 'tool', tool: 'Bash', input: { command: `git commit -m "${message}"` } })
const edit = path => ({ kind: 'tool', tool: 'Edit', input: { path, old: 'a', new: 'b' } })
const agent = { kind: 'tool', tool: 'Agent', input: { description: 'build', prompt: 'build stage 2' } }

export const SCENARIOS = [
  {
    name: 'a commit closing a stage with an unticked check is denied',
    fixture: { committed: { 'docs/PLAN.md': UNTICKED, [REPORT]: reportWith(2) }, staged: { 'docs/PLAN.md': closed(UNTICKED) } },
    steps: [user('close stage 2'), { ...commit('Stage 2: share mode'), expect: { kind: 'deny', has: ['closes stage 2', 'controls work on touch'], lacks: ['link opens read-only'] } }],
  },
  {
    name: 'a stage close with a check reworded since it was first seen, and no decision quoting it, is denied, naming the check',
    fixture: { committed: { 'docs/PLAN.md': TICKED, [REPORT]: reportWith(2) }, staged: { 'docs/PLAN.md': closed(reworded()) } },
    steps: [
      { ...commit('Stage 2: share mode'), expect: { kind: 'deny', has: ['closes stage 2', 'reworded or removed', '"controls work on touch" → "controls work on a phone"', 'Stage 2 check changed:'], lacks: ['"link opens read-only"'] } },
    ],
  },
  {
    name: 'the same reworded-check close passes once a dated decision quotes the first-seen text',
    fixture: { committed: { 'docs/PLAN.md': TICKED, [REPORT]: reportWith(2) }, staged: { 'docs/PLAN.md': closed(reworded(LOGGED)) } },
    steps: [
      { ...commit('Stage 2: share mode'), expect: { kind: 'allow' } },
    ],
  },
  {
    name: 'a stage close without an evidence report is denied',
    fixture: { committed: { 'docs/PLAN.md': TICKED }, staged: { 'docs/PLAN.md': closed(TICKED) } },
    steps: [user('close stage 2'), { ...commit('Stage 2: share mode'), expect: { kind: 'deny', has: ['closes stage 2', REPORT, 'jbit:verify for stage 2'] } }],
  },
  {
    name: 'a stage close with its checks ticked and its report passes',
    fixture: { committed: { 'docs/PLAN.md': TICKED, [REPORT]: reportWith(2) }, staged: { 'docs/PLAN.md': closed(TICKED) } },
    steps: [user('close stage 2'), { ...commit('Stage 2: share mode'), expect: { kind: 'allow' } }],
  },
  {
    name: 'a stage close whose report links a missing screenshot is denied, naming the file',
    fixture: { committed: { 'docs/PLAN.md': TICKED, [REPORT]: reportWithShot() }, staged: { 'docs/PLAN.md': closed(TICKED) } },
    steps: [user('close stage 2'), { ...commit('Stage 2: share mode'), expect: { kind: 'deny', has: ['closes stage 2', SHOT, 'jbit:verify'] } }],
  },
  {
    name: 'the same stage close passes once the screenshot exists',
    fixture: { committed: { 'docs/PLAN.md': TICKED, [REPORT]: reportWithShot(), [SHOT]: '\x89PNG\r\n' }, staged: { 'docs/PLAN.md': closed(TICKED) } },
    steps: [user('close stage 2'), { ...commit('Stage 2: share mode'), expect: { kind: 'allow' } }],
  },
  {
    name: 'a stage close whose report links a missing .webm video is denied, naming the file',
    fixture: { committed: { 'docs/PLAN.md': TICKED, [REPORT]: reportWithVideo() }, staged: { 'docs/PLAN.md': closed(TICKED) } },
    steps: [user('close stage 2'), { ...commit('Stage 2: share mode'), expect: { kind: 'deny', has: ['closes stage 2', VIDEO, 'jbit:verify'] } }],
  },
  {
    name: 'a stage close whose report links a missing .mp4 video is denied, naming the file',
    fixture: { committed: { 'docs/PLAN.md': TICKED, [REPORT]: reportWithVideo('drawer-1280-dark.mp4') }, staged: { 'docs/PLAN.md': closed(TICKED) } },
    steps: [user('close stage 2'), { ...commit('Stage 2: share mode'), expect: { kind: 'deny', has: ['closes stage 2', MP4, 'jbit:verify'] } }],
  },
  {
    name: 'the same stage close passes once the video exists',
    fixture: { committed: { 'docs/PLAN.md': TICKED, [REPORT]: reportWithVideo(), [VIDEO]: '\x1aE\xdf\xa3' }, staged: { 'docs/PLAN.md': closed(TICKED) } },
    steps: [user('close stage 2'), { ...commit('Stage 2: share mode'), expect: { kind: 'allow' } }],
  },
  {
    name: 'a stage close whose fail-first row links no red file is denied, naming the check',
    fixture: { committed: { 'docs/PLAN.md': TICKED, [REPORT]: reportFailFirst('out-2.txt') }, staged: { 'docs/PLAN.md': closed(TICKED) } },
    steps: [user('close stage 2'), { ...commit('Stage 2: share mode'), expect: { kind: 'deny', has: ['closes stage 2', 'has fail-first check', 'no failing run behind', 'controls work on touch', 'links no `red-*.txt`'], lacks: ['check 1'] } }],
  },
  {
    name: 'a stage close whose fail-first row links a red file ending `exit 0` is denied',
    fixture: { committed: { 'docs/PLAN.md': TICKED, [REPORT]: reportFailFirst('[red](red-x.txt)'), [RED]: '$ npm test\nok 1 - touch\nexit 0\n' }, staged: { 'docs/PLAN.md': closed(TICKED) } },
    steps: [user('close stage 2'), { ...commit('Stage 2: share mode'), expect: { kind: 'deny', has: ['closes stage 2', 'controls work on touch', RED, 'non-zero code'] } }],
  },
  {
    name: 'a stage close whose fail-first row links a missing red file is denied, naming the file',
    fixture: { committed: { 'docs/PLAN.md': TICKED, [REPORT]: reportFailFirst('[red](red-x.txt)') }, staged: { 'docs/PLAN.md': closed(TICKED) } },
    steps: [user('close stage 2'), { ...commit('Stage 2: share mode'), expect: { kind: 'deny', has: ['closes stage 2', 'controls work on touch', RED, 'neither in the commit nor in the working tree'] } }],
  },
  {
    name: 'a stage close whose fail-first row links a red file ending `exit 1` passes',
    fixture: { committed: { 'docs/PLAN.md': TICKED, [REPORT]: reportFailFirst('[red](red-x.txt)'), [RED]: '$ npm test\nnot ok 1 - touch\nexit 1\n' }, staged: { 'docs/PLAN.md': closed(TICKED) } },
    steps: [user('close stage 2'), { ...commit('Stage 2: share mode'), expect: { kind: 'allow' } }],
  },
  {
    name: 'a stage close whose plan marks a check fail-first and whose report row drops the marker is denied, naming the counts',
    fixture: { committed: { 'docs/PLAN.md': TICKED_MARKED, [REPORT]: reportWith(2) }, staged: { 'docs/PLAN.md': closed(TICKED_MARKED) } },
    steps: [user('close stage 2'), { ...commit('Stage 2: share mode'), expect: { kind: 'deny', has: ['closes stage 2', 'has 0 fail-first rows', 'marks 1 check fail-first in `## Now`', 'Copy each check into its row'] } }],
  },
  {
    name: 'a stage close whose rows carry no fail-first marker needs no red file',
    fixture: { committed: { 'docs/PLAN.md': TICKED, [REPORT]: reportWith(2).replace('| check 2 |', '| check 2 (proof: test) |') }, staged: { 'docs/PLAN.md': closed(TICKED) } },
    steps: [user('close stage 2'), { ...commit('Stage 2: share mode'), expect: { kind: 'allow' } }],
  },
  {
    name: 'removing a screenshot and committing on the same line is denied before it runs',
    fixture: { committed: { 'docs/PLAN.md': TICKED, [REPORT]: reportWithShot(), [SHOT]: '\x89PNG\r\n' }, staged: { 'docs/PLAN.md': closed(TICKED) } },
    steps: [
      user('close stage 2'),
      {
        kind: 'tool',
        tool: 'Bash',
        input: { command: `rm ${SHOT} && git add -A && git commit -m "Stage 2: share mode"` },
        expect: { kind: 'deny', has: ['changes files under `docs/evidence/`', 'commits on the same line', 'its own command first'] },
      },
    ],
  },
  {
    name: 'a git clean or a glob that may reach the evidence, on the line that commits, is denied before it runs',
    fixture: { committed: { 'docs/PLAN.md': TICKED, [REPORT]: reportWithShot(), [SHOT]: '\x89PNG\r\n' }, staged: { 'docs/PLAN.md': closed(TICKED) } },
    steps: [
      user('close stage 2'),
      ...['git clean -fdX', 'rm -r docs/evid*'].map(change => ({
        kind: 'tool',
        tool: 'Bash',
        input: { command: `${change} && git commit -m "Stage 2: share mode"` },
        expect: { kind: 'deny', has: ['changes files under `docs/evidence/`', 'commits on the same line', 'its own command first'] },
      })),
    ],
  },
  {
    name: 'a secret in a staged commit is denied, named by kind and never by value',
    fixture: { committed: { 'docs/PLAN.md': TICKED }, staged: { 'src/client.ts': `export const token = "${FAKE_KEYS.GH}"\n` } },
    steps: [user('commit the client'), { ...commit('wire client'), expect: { kind: 'deny', has: ['src/client.ts:1: a GitHub token', 'environment variable'], lacks: [FAKE_KEYS.GH] } }],
  },
  {
    name: 'a clean commit passes',
    fixture: { committed: { 'docs/PLAN.md': TICKED }, staged: { 'src/client.ts': 'export const token = process.env.GH_TOKEN\n' } },
    steps: [user('commit the client'), { ...commit('wire client'), expect: { kind: 'allow' } }],
  },
  {
    name: 'under attended autopilot, an edit in a held risky stage is denied, the plan itself is not',
    fixture: { committed: { 'docs/PLAN.md': RISKY } },
    steps: [
      user('/jbit:autopilot attended'),
      { ...edit('src/login.ts'), expect: { kind: 'deny', has: ['JBIT autopilot is holding', 'Stage 2 of 3', 'auth'] } },
      { ...edit('docs/PLAN.md'), expect: { kind: 'allow' } },
    ],
  },
  {
    name: 'under attended autopilot, a builder agent in a held risky stage is denied',
    fixture: { committed: { 'docs/PLAN.md': RISKY } },
    steps: [user('/jbit:autopilot attended'), { ...agent, expect: { kind: 'deny', has: ['JBIT autopilot is holding', 'Stage 2 of 3'] } }],
  },
  {
    name: "the user's approval releases a held stage",
    fixture: { committed: { 'docs/PLAN.md': RISKY } },
    steps: [user('/jbit:autopilot attended'), user('yes, use the session cookie'), { ...edit('src/login.ts'), expect: { kind: 'allow' } }],
  },
  {
    name: 'an outward command under autopilot is denied',
    fixture: { committed: { 'docs/PLAN.md': DRIVING } },
    steps: [
      user('/jbit:autopilot'),
      { kind: 'tool', tool: 'Bash', input: { command: 'git push origin main' }, expect: { kind: 'deny', has: ['holds outward-facing steps for the user (git push)'] } },
      { kind: 'tool', tool: 'Bash', input: { command: 'git status' }, expect: { kind: 'allow' } },
    ],
  },
  {
    name: 'turn end under armed autopilot with stages left keeps the run going',
    fixture: { committed: { 'docs/PLAN.md': DRIVING } },
    steps: [user('/jbit:autopilot'), { kind: 'stop', expect: { kind: 'block', has: ['jbit:autopilot', 'Next: 2. Share mode'] } }],
  },
  {
    name: "a Mode line an earlier session left never drives a fresh session: the turn ends, a push isn't held",
    fixture: { committed: { 'docs/PLAN.md': LEFT_UNATTENDED } },
    steps: [
      user('where are we?'),
      { kind: 'tool', tool: 'Bash', input: { command: 'git push origin main' }, expect: { kind: 'allow' } },
      { kind: 'stop', expect: { kind: 'allow' } },
      { kind: 'stop', expect: { kind: 'allow' } },
    ],
  },
  {
    name: 'turn end without autopilot lets the turn end',
    fixture: { committed: { 'docs/PLAN.md': TICKED } },
    steps: [user('where are we?'), { kind: 'stop', expect: { kind: 'allow' } }],
  },
  {
    name: "a prompt carries the plan's ## Now into context",
    fixture: { committed: { 'docs/PLAN.md': TICKED } },
    steps: [{ ...user('what is next?'), expect: { kind: 'context', has: ['Stage 2 of 3 · Share mode'] } }],
  },
]
