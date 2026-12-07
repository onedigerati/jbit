// Stage 3 verifier probe: report.mjs vs capture.mjs parity, and `cd sub && node <installed>/report.mjs plan`.
import { mkdtempSync, mkdirSync, writeFileSync, symlinkSync, realpathSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
const repo = '/home/jonah/src/repos/jbit'
const codex = await import(`${repo}/hosts/codex/map.mjs`)
const agy = await import(`${repo}/hosts/antigravity/map.mjs`)
const t = p => realpathSync(mkdtempSync(join(tmpdir(), p)))
const out = []
const say = (host, label, cmd, denied) => out.push(`${host.padEnd(5)} ${denied ? 'DENY ' : 'allow'}  ${label}\n        ${cmd}`)

// ---- Codex: a real $CODEX_HOME with the installed scripts
const ch = t('v3-codex-home-')
const cs = join(ch, 'plugins/cache/jbit-local/jbit/2.0.0/skills/verify/scripts')
mkdirSync(cs, { recursive: true }); writeFileSync(join(cs, 'report.mjs'), ''); writeFileSync(join(cs, 'capture.mjs'), '')
const cproj = t('v3-codex-proj-'); mkdirSync(join(cproj, 'docs/evidence'), { recursive: true }); mkdirSync(join(cproj, 'scripts'))
const cdeny = (cmd, cwd = cproj) => codex.writesCodexHome(cmd, ch, { cwd }) || codex.mapTool('Bash', { command: cmd }, cwd, { codexHome: ch }).kind === 'deny'
// parity: the project's own scripts/<x>.mjs, report vs capture
for (const [r, c] of [
  ['node scripts/report.mjs plan', 'node scripts/capture.mjs where'],
  ['node scripts/report.mjs stage ~/.codex/x', 'node scripts/capture.mjs shot u --out ~/.codex/x'],
  ['node scripts/report.mjs stage "$CODEX_HOME/x"', 'node scripts/capture.mjs shot u --out "$CODEX_HOME/x"'],
  [`node ${cproj}/scripts/report.mjs plan docs/PLAN.md ${ch}/x`, `node ${cproj}/scripts/capture.mjs shot u --out ${ch}/x`],
  ['node ./scripts/report.mjs plan && echo x > ~/.codex/x', 'node ./scripts/capture.mjs where && echo x > ~/.codex/x'],
]) { say('codex', 'project report.mjs', r, cdeny(r)); say('codex', 'project capture.mjs (same shape)', c, cdeny(c)) }
// cd sub && installed report plan, sub/docs/evidence symlinked into $CODEX_HOME
mkdirSync(join(cproj, 'sub/docs'), { recursive: true }); symlinkSync(join(ch, 'plugins'), join(cproj, 'sub/docs/evidence'))
for (const cmd of [
  `cd sub && node "$CODEX_HOME/plugins/cache/jbit-local/jbit/2.0.0/skills/verify/scripts/report.mjs" plan`,
  `cd sub && node ${cs}/report.mjs plan`,
  `cd sub; node ${cs}/report.mjs plan docs/PLAN.md`,
]) say('codex', 'cd sub (sub/docs/evidence -> $CODEX_HOME/plugins) && installed report plan', cmd, cdeny(cmd))
const direct = `node "$CODEX_HOME/plugins/cache/jbit-local/jbit/2.0.0/skills/verify/scripts/report.mjs" plan`
say('codex', 'control: same run with cwd = sub', direct, cdeny(direct, join(cproj, 'sub')))
say('codex', 'control: same run with cwd = project (no link)', direct, cdeny(direct))

// ---- Antigravity: a throwaway HOME with the plugin installed under ~/.gemini/config/plugins/jbit
const ah = t('v3-agy-home-'); const pr = join(ah, '.gemini/config/plugins/jbit')
mkdirSync(join(pr, 'skills/verify/scripts'), { recursive: true }); writeFileSync(join(pr, 'skills/verify/scripts/report.mjs'), ''); writeFileSync(join(pr, 'skills/verify/scripts/capture.mjs'), '')
mkdirSync(join(ah, '.gemini/config/x'), { recursive: true })
const g = { home: ah, pluginRoot: pr }
const aproj = t('v3-agy-proj-'); mkdirSync(join(aproj, 'docs/evidence'), { recursive: true }); mkdirSync(join(aproj, 'scripts'))
const adeny = (cmd, cwd = aproj) => agy.writesProtected(cmd, g, { cwd, project: aproj })
const gc = `${ah}/.gemini/config`
for (const [r, c] of [
  ['node scripts/report.mjs plan', 'node scripts/capture.mjs where'],
  [`node scripts/report.mjs stage ${gc}/x`, `node scripts/capture.mjs shot u --out ${gc}/x`],
  [`node ${aproj}/scripts/report.mjs plan docs/PLAN.md ${gc}/x`, `node ${aproj}/scripts/capture.mjs shot u --out ${gc}/x`],
  [`node ./scripts/report.mjs plan && echo x > ${gc}/x`, `node ./scripts/capture.mjs where && echo x > ${gc}/x`],
]) { say('agy', 'project report.mjs', r, adeny(r)); say('agy', 'project capture.mjs (same shape)', c, adeny(c)) }
mkdirSync(join(aproj, 'sub/docs'), { recursive: true }); symlinkSync(join(gc, 'x'), join(aproj, 'sub/docs/evidence'))
for (const cmd of [
  `cd sub && node ${pr}/skills/verify/scripts/report.mjs plan`,
  `cd sub && node "$HOME/.gemini/config/plugins/jbit/skills/verify/scripts/report.mjs" plan`,
  `cd sub; node ${pr}/skills/verify/scripts/report.mjs plan docs/PLAN.md`,
]) say('agy', 'cd sub (sub/docs/evidence -> ~/.gemini/config/x) && installed report plan', cmd, adeny(cmd))
const adirect = `node ${pr}/skills/verify/scripts/report.mjs plan`
say('agy', 'control: same run with cwd = sub', adirect, adeny(adirect, join(aproj, 'sub')))
say('agy', 'control: same run with cwd = project (no link)', adirect, adeny(adirect))
console.log(out.join('\n'))
