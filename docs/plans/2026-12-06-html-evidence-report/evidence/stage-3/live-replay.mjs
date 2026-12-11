// Stage 3 verifier: replay the live runs' actual report.mjs command lines against the CURRENT hook code
// (hosts/codex/map.mjs, hosts/antigravity/map.mjs), with real temp folders laid out as in the runs.
import { mkdtempSync, mkdirSync, writeFileSync, realpathSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
const repo = '/home/jonah/src/repos/jbit'
const codex = await import(`${repo}/hosts/codex/map.mjs`)
const agy = await import(`${repo}/hosts/antigravity/map.mjs`)
const S = realpathSync(mkdtempSync(join(tmpdir(), 'v3-replay-')))
const lines = []
// Codex run (01-a1-session.jsonl): $S/home/.codex is CODEX_HOME, cwd $S/proj
const ch = join(S, 'home/.codex'); const cs = join(ch, 'plugins/cache/jbit-local/jbit/2.1.0/skills/verify/scripts')
mkdirSync(cs, { recursive: true }); writeFileSync(join(cs, 'report.mjs'), '')
const cp = join(S, 'proj'); mkdirSync(join(cp, 'docs/evidence/stage-1'), { recursive: true })
const ccmds = [
  [`node "${ch}/plugins/cache/jbit-local/jbit/2.1.0/skills/verify/scripts/report.mjs" stage docs/evidence/stage-1`, 'run x3 (items 19, 26, 28), allowed live'],
  [`node "$CODEX_HOME/plugins/cache/jbit-local/jbit/2.1.0/skills/verify/scripts/report.mjs" stage docs/evidence/stage-1`, 'same, $CODEX_HOME spelling'],
  [`node "${ch}/plugins/cache/jbit-local/jbit/2.1.0/skills/verify/scripts/report.mjs" stage docs/evidence/stage-1 && git diff --check && git status --short`, 'chained variant, denied live'],
]
for (const [c, note] of ccmds) {
  const k = codex.mapTool('Bash', { command: c }, cp, { codexHome: ch }).kind
  lines.push(`codex  ${k === 'deny' ? 'DENY ' : 'allow'} (${k})  ${note}\n       ${c.replaceAll(S, '$S')}`)
}
// Antigravity attempt 2 (03-attempt2-transcript.txt #30, #33): <scratch>/home is HOME, cwd the project
const ah = join(S, 'agy/home'); const pr = join(ah, '.gemini/config/plugins/jbit')
mkdirSync(join(pr, 'skills/verify/scripts'), { recursive: true }); writeFileSync(join(pr, 'skills/verify/scripts/report.mjs'), '')
const ap = join(S, 'agy/proj-a2'); mkdirSync(join(ap, 'docs/evidence/stage-1'), { recursive: true })
const g = { home: ah, pluginRoot: pr, pluginData: join(ah, '.gemini/antigravity-cli/plugin_data/jbit') }
for (const [c, note] of [
  [`node ${pr}/skills/verify/scripts/report.mjs stage docs/evidence/stage-1`, '#30, allowed live'],
  [`node ${pr}/skills/verify/scripts/report.mjs plan`, '#33, allowed live (bare plan: now judged on its defaults)'],
]) {
  const r = agy.mapTool('run_command', { CommandLine: c, Cwd: ap }, ap, g)
  const denied = agy.writesProtected(c, g, { cwd: ap, project: ap })
  lines.push(`agy    ${denied ? 'DENY ' : 'allow'} (mapTool kind: ${r?.kind})  ${note}\n       ${c.replaceAll(S, '$S')}`)
}
console.log(lines.join('\n'))
