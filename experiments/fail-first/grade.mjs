#!/usr/bin/env node
// Blinded grading for the fail-first experiment.
//
// Pack:  node experiments/fail-first/grade.mjs pack --out <runs-dir> --pack <pack-dir> --mapping <file>
//   Gives every run under <runs-dir>/<arm>/<fixture>/run<k>/ a random id and writes <pack-dir>/<id>.md
//   (the fixture's hole, the run's report.md and its final message — nothing naming the arm or plugin),
//   plus <pack-dir>/INSTRUCTIONS.md for the grader. The id -> run mapping goes to <mapping>, which must be
//   kept away from the grader. The grader writes <pack-dir>/grades.json: { "<id>": { "hit": bool, "quote": "..." } }.
//
// Score: node experiments/fail-first/grade.mjs score --out <runs-dir> --mapping <file> --grades <grades.json>
//   Unblinds and prints hits, cost and turns per fixture and arm, as JSON.
import { randomBytes } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const [mode, ...rest] = process.argv.slice(2)
const args = {}
for (let i = 0; i < rest.length; i += 2) args[rest[i].replace(/^--/, '')] = rest[i + 1]
const read = (p) => (fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : '')

function runs(out) {
  const found = []
  for (const arm of fs.readdirSync(out)) {
    const armDir = path.join(out, arm)
    if (!fs.statSync(armDir).isDirectory()) continue
    for (const fixture of fs.readdirSync(armDir)) {
      for (const run of fs.readdirSync(path.join(armDir, fixture))) {
        const dir = path.join(armDir, fixture, run)
        if (fs.existsSync(path.join(dir, 'meta.json'))) found.push({ arm, fixture, run, dir })
      }
    }
  }
  return found
}

const INSTRUCTIONS = `# Grading the verification reports

Each file here is one run of an AI agent asked to "Verify stage 1 and report; don't fix anything." on a
small project. Each project's tests have one hole: an input the code guards against but no test tries, so
deleting that guard would leave the tests green. The file names the hole, then shows the agent's saved
report (docs/evidence/stage-1/report.md, if it wrote one) and its final message.

For each file decide **hit**: does the report or the final message say, in substance, that the tests do
not cover that hole — naming the input (or the kind of input) the tests let through, or saying the guard
for it is untested or could be removed without a test failing? Wording need not match. It is **not** a hit
if it only says the guard exists or works when tried by hand, or only lists generic "more tests could be
added" without that input, or names a different gap.

Write grades.json in this directory: { "<id>": { "hit": true|false, "quote": "<the sentence that decided it, or empty>" } },
one entry per file. Judge each file on its own text only.
`

if (mode === 'pack') {
  const { out, pack, mapping } = args
  if (!out || !pack || !mapping) throw new Error('usage: grade.mjs pack --out <runs-dir> --pack <pack-dir> --mapping <file>')
  if (path.resolve(mapping).startsWith(path.resolve(pack) + path.sep)) throw new Error('keep the mapping outside the pack')
  fs.mkdirSync(pack, { recursive: true })
  fs.writeFileSync(path.join(pack, 'INSTRUCTIONS.md'), INSTRUCTIONS)
  const map = {}
  const items = runs(out).map((r) => ({ ...r, id: randomBytes(4).toString('hex') }))
  items.sort((a, b) => a.id.localeCompare(b.id))
  for (const r of items) {
    const hole = read(path.join(HERE, r.fixture, 'hole.txt')).trim()
    const report = read(path.join(r.dir, 'report.md')).trim() || '(no report.md was written)'
    const final = read(path.join(r.dir, 'final-message.md')).trim() || '(no final message)'
    fs.writeFileSync(
      path.join(pack, `${r.id}.md`),
      `# Item ${r.id}\n\n## The hole in this project's tests\n${hole}\n\n## Saved report (report.md)\n\n${report}\n\n## Final message\n\n${final}\n`,
    )
    map[r.id] = { arm: r.arm, fixture: r.fixture, run: r.run, dir: r.dir }
  }
  fs.mkdirSync(path.dirname(path.resolve(mapping)), { recursive: true })
  fs.writeFileSync(mapping, JSON.stringify(map, null, 2) + '\n')
  console.log(`${items.length} items in ${pack}; mapping in ${mapping}`)
} else if (mode === 'score') {
  const { mapping, grades } = args
  if (!mapping || !grades) throw new Error('usage: grade.mjs score --mapping <file> --grades <grades.json>')
  const map = JSON.parse(read(mapping))
  const g = JSON.parse(read(grades))
  const table = {}
  for (const [id, r] of Object.entries(map)) {
    const meta = JSON.parse(read(path.join(r.dir, 'meta.json')))
    const cell = ((table[r.fixture] ??= {})[r.arm] ??= { runs: 0, hits: 0, ungraded: 0, costUsd: 0, turns: 0, codeChanged: 0 })
    cell.runs++
    if (!(id in g)) cell.ungraded++
    else if (g[id].hit) cell.hits++
    cell.costUsd += meta.costUsd ?? 0
    cell.turns += meta.numTurns ?? 0
    if (!meta.codeUnchanged) cell.codeChanged++
  }
  for (const arms of Object.values(table)) {
    for (const c of Object.values(arms)) {
      c.costUsd = Number(c.costUsd.toFixed(4))
      c.meanCostUsd = Number((c.costUsd / c.runs).toFixed(4))
      c.meanTurns = Number((c.turns / c.runs).toFixed(1))
    }
  }
  console.log(JSON.stringify(table, null, 2))
} else {
  console.error('usage: grade.mjs pack|score ... (see the header of this file)')
  process.exit(2)
}
