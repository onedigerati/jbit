# JBIT plan

## Goal
Make the verify skill's capture script find a monorepo's own Playwright. Today `findPlaywright` in `plugins/jbit/skills/verify/scripts/capture.mjs` accepts a package only when its real path is inside `<project>/node_modules/`, so a pnpm workspace package (linked into `<root>/node_modules/.pnpm/`) or an npm/Yarn package hoisted to `<root>/node_modules/` falls back to the JBIT cache or exit 3. Done: from a workspace package, the script uses Playwright installed in the package's or the workspace root's `node_modules`, and nothing above the git top level, global stores or `NODE_PATH`. A miss names any link it rejected and why, and run at a workspace root it suggests `--project <package>`. The Copilot, Codex and Antigravity packages are rebuilt from the plugin, and the suite, docs check, host tests, parity and validate stay green.
Evidence: [2026-12-03-monorepo-playwright/evidence/](2026-12-03-monorepo-playwright/evidence/)

## Baseline
2026-12-03 · at `7374231`: tests: 584 pass, 0 fail (`claude plugin test plugins/jbit`) · docs checks: 58 pass (`node --test plugins/jbit/tests/docs.check.mjs`) · capture checks: 17 pass, 11 skipped, as no browser cache was set (`node --test plugins/jbit/tests/capture.check.mjs`) · host tests: 178 pass (`node --test hosts/build.test.mjs hosts/copilot/hook.test.mjs hosts/codex/hook.test.mjs hosts/antigravity/hook.test.mjs`) · parity: 35 pass (`node --test hosts/parity/codex.test.mjs hosts/parity/copilot.test.mjs hosts/parity/antigravity.test.mjs`) · validate: passes (`claude plugin validate .`)

## Now
All stages done. Stage 1: [evidence](2026-12-03-monorepo-playwright/evidence/stage-1/report.md) · Stage 2: [evidence](2026-12-03-monorepo-playwright/evidence/stage-2/report.md) · Stage 3: [evidence](2026-12-03-monorepo-playwright/evidence/stage-3/report.md)
Agents: wide — confirmed 2026-12-03 15:34

## Stages
- [x] 1. Workspace lookup — accept the workspace root's `node_modules`, bounded by a workspace marker and the git top level; tests; live pnpm run; rebuild hosts — [evidence](2026-12-03-monorepo-playwright/evidence/stage-1/report.md)
- [x] 2. Miss messages — name rejected links and their targets, suggest `--project` at a workspace root, say Yarn PnP isn't supported; verify skill note; rebuild hosts — [evidence](2026-12-03-monorepo-playwright/evidence/stage-2/report.md)
- [x] 3. Core-only import — always import `playwright-core`, resolved beside `playwright`/`@playwright/test` and bounded the same way; tests; rebuild hosts — [evidence](2026-12-03-monorepo-playwright/evidence/stage-3/report.md)

## Decisions
- 2026-12-03 · Agents: wide, confirmed by the user in this session.
- 2026-12-03 · Agents: wide, named by the user in their autopilot command ("Jbit Autopilot Wide"); re-stamped 15:34.
- 2026-12-03 · The live check may download pnpm (via npx) and `playwright-core@1.65.0` into the session scratchpad, never the repo — the user's yes, 2026-12-03.
- 2026-12-03 · (pm) Scale: two stages, one plan; no charter. Why: one function and its messages.
- 2026-12-03 · (pm) The workspace root is the nearest folder from the project upward that holds `pnpm-workspace.yaml`, or a `package.json` whose `workspaces` is an array or an object with a `packages` array; `lerna.json` and `nx.json` don't count. The search stops at the git top level, the nearest folder holding a `.git` file or folder. Why: these are the markers that change where `node_modules` live ([research](../research/js-workspace-layouts-2026-12.md)).
- 2026-12-03 · (pm) With no `.git` above the project, the lookup stays as today: the project's own `node_modules` only. Why: without the git bound, a stray marker in a home or shared folder would widen what the script runs.
- 2026-12-03 · (pm) A package in a submodule whose workspace root is in the superproject isn't found (the walk stops at the submodule's `.git` file); accepted. Why: it fails safe to the cache, never to code outside the repo ([research](../research/js-workspace-layouts-2026-12.md)).
- 2026-12-03 · (pm) Global stores stay rejected: pnpm `enableGlobalVirtualStore`, a `virtualStoreDir` outside the root, Bun's global store. Stage 2 names the rejected target. Why: code outside the repo is what the boundary keeps out ([research](../research/js-workspace-layouts-2026-12.md)).
- 2026-12-03 · (pm) At a workspace root, the script never picks a member package's Playwright itself; stage 2's message lists members that have one (from simple `<dir>/*` and `<dir>` patterns only) and suggests `--project`. Why: members can pin different versions, and full glob expansion of `**` and `!` isn't worth it for a hint ([research](../research/js-workspace-layouts-2026-12.md)).
- 2026-12-03 · (pm) Risk: stage 1 changes which project code the script runs, so it gets the security pass; stage 2 changes only messages and skill text (UI only).
- 2026-12-03 · (unattended) From stage 1's security review: a `.git` or workspace marker counts only when the current user owns it (POSIX), and a `node_modules` that is itself a link isn't trusted. Why: a planted `/tmp/.git` or a linked `node_modules` would otherwise widen the code the script runs beyond the repo.
- 2026-12-03 · (unattended) `workspaces: []` isn't a marker, and the walk starts from the project's real path. Why: the research note requires a non-empty array, and the rest of the lookup already compares real paths.
- 2026-12-03 · (pm) Stage 1 fixes `hosts/antigravity/hook.test.mjs`'s path to evidence the last archive moved. Why: check 6 needs the host tests green, and they had failed since `4c5fcaa`.
- 2026-12-03 · (pm) Stage 2's `--project` hint is relative to where the command runs, not to the workspace root. Why: run from another folder, a root-relative path would point at the wrong place.
- 2026-12-03 · (pm) A `!` member pattern is skipped, not applied, so an excluded member can still appear in the hint list. Why: the list is a hint, and the plan's decision expands only `<dir>/*` and `<dir>`.
- 2026-12-03 · (pm) The Antigravity build's substitution for the verify skill's exit-3 sentence now matches the new wording (no host browser tools there). Why: the old one no longer matched, and the build failed.
- 2026-12-03 · Stage 3 added: the script imports only `playwright-core`, bounded the same way, so `playwright`'s and `@playwright/test`'s own requires can't load code from outside the repo — the user's yes to the recommendation, after the plan's first close. It fits the Goal (nothing above the git top level or `NODE_PATH`), so it joins this plan.
- 2026-12-03 · (pm) Stage 3's live check reuses stage 1's pnpm workspace and downloads nothing new. Why: the user's download yes named pnpm and `playwright-core@1.65.0` only; an `@playwright/test`-only pnpm layout is covered by a test.
- 2026-12-03 · (pm) Stage 3 also confines what Playwright loads: it sets `WS_NO_BUFFER_UTIL` and `WS_NO_UTF_8_VALIDATE`, and a resolve hook (`module.registerHooks`, else `Module._resolveFilename`) refuses any module outside the allowed folders, for the project's Playwright and the cache's alike. Why: the security review showed `playwright-core` itself runs `require("bufferutil")` on import, unbounded; a planted one ran through `NODE_PATH` (reproduced). Its other optional requires (proxy auth, BiDi, CLI) are covered by the same hook.
- 2026-12-03 · (pm) The cache branch now checks the real path of its entry against `<cache>/lib/node_modules/` with a separator, like the project branch. Why: the same review; cheap, and the hook needs the folder anyway.
- 2026-12-03 · Released as 2.1.0 and pushed to `origin/main` (the marketplaces read the repo): the user's choice of version and their "push and publish". The plugin, the three host packages and their marketplace files, and the field guide say 2.1.0.

## Open questions
- From stage 3's second security review, deferred:
  - Without `module.registerHooks` (Node before 22.15), the fallback guards `require` only; `import()` is unguarded there. Playwright 1.65.0's only such import is `import("vite")` on its dev-server path, which screenshots don't take. JBIT's hosts already need Node 22.18.
  - Node processes Playwright itself starts (`run-driver`, its client and CLI paths) don't inherit the guard; `chromium.launch` doesn't start any. They do inherit `WS_NO_*`.
  - A `--require`/`--import` preload in `NODE_OPTIONS` runs before the script and in every child; the script could warn about it or refuse to run.
- From stage 3's review, deferred: in one folder, `playwright-core` is tried before the wrappers, so in an npm-hoisted folder an unrelated top-level `playwright-core@A` wins over the `@B` nested under the project's `@playwright/test` (a different browser revision than the tests use). Existing behaviour; prefer the wrappers' chain when both are present?
- From stage 1's review, deferred:
  - ~~Only Playwright's entry file is bounded~~: taken on as stage 3.
  - ~~The cache branch checks `entry.startsWith(lib)` without a real path or trailing separator~~: fixed in stage 3.
  - A `package.json` with a byte order mark fails `JSON.parse`, so a Windows-edited workspace root quietly isn't one; stage 2's miss message could say so.
- Screenshot evidence, from the last plan's reviews, for the user:
  - A python heredoc that edits only `docs/PLAN.md`, on the same line as a commit, is now refused by the cautious evidence rule (it names `docs`); harmless, but one extra command ([stage 3 report](2026-11-23-screenshot-evidence/evidence/stage-3/report.md)).
  - The plan-file same-line rule applies only under autopilot; outside it, a check after the commit catches a stage closed that way. Extending it is a scope call.
  - On Codex, screenshots need the sandbox off for the capture command, and the allowed command still loads Playwright from the project's `node_modules`.
  - A symlink or a folder named like an image in the stage folder counts as a present screenshot.
- Carried from [Copilot and Codex hosts](2026-11-20-copilot-codex-hosts.md), all for the user:
  - What 2.0.0 users lose from 1.x (role agents and their overrides, the `CLAUDE.md` fan-out limit, the handoff overflow rule and `review.md`, the verifier `report.md` workaround); carrying any of it into 2.0.x is for a later plan.
  - Single-run eval drops between 0.18.1 and 1.0.0 (charter-prd, regression-caught, research-spike) were never re-run with more runs.
  - The secret guard can't see commits made through config-file git aliases (`git ci`), `git $x`, or scripts.
  - `hosts/parity/claude.test.ts` sends a prompt before composing it; settle Claude Code's real order when a scenario judges an arming prompt's context.
  - On Claude Code, the commit guard steps aside when git fails (huge diff, timeout); Copilot's shim fails closed ([review](2026-11-20-copilot-codex-hosts/evidence/stage-2/review.md)).
  - The commit gate trusts any tick it has seen, so a check can be ticked in one commit and the stage closed in the next ([review](2026-11-20-copilot-codex-hosts/evidence/stage-4/review.md)).
  - Codex: `~/.CODEX/…` on a case-insensitive file system gets past the `$CODEX_HOME` guard; a missing `node` or failed import likely fails open; the guard is best-effort against shell obfuscation ([review](2026-11-20-copilot-codex-hosts/evidence/stage-6/review.md)).
  - In a held stage, a shell write gets through on every host; the hold covers edit tools and Agent, not Bash ([report](2026-11-20-copilot-codex-hosts/evidence/stage-6/report.md)).
  - A model can write "User approved stage <n>" into the plan's text; the hold doesn't read it ([review](2026-11-20-copilot-codex-hosts/evidence/stage-7/review.md)).
  - `plugins/jbit/evals-ablation/` and the root `CLAUDE.md` are untracked; commit or drop.
- Antigravity, from the spike: in `-p` auto mode the model ran `run_command` (`find`, `ls`, `ps`) without a prompt while the probe hook allowed it; whether the host's own permission check ran is unsettled. Stage 2's hook must not assume the host stops anything it allows.
- Antigravity, deferred from the stage 2 review ([review](2026-11-25-antigravity-host/evidence/stage-2/review.md)), for stage 3 or later:
  - Shell obfuscation (`~/.gem''ini/…`, globs, `${D}ini`) and an upper-case `.GEMINI` on a case-insensitive file system get past the home guard; the guard is best-effort, as on Codex.
  - `notebook_execution` stays denied (no command line to judge), and `call_mcp_tool`/browser JavaScript are allowed unless their arguments look like paths or commands.
  - Whether `invocationNum` 0 after a `Stop` continue resets the hook's cap of 8 is unproven live; concurrent hook calls can lose a state update; `/jbit:approve` typed by the user arrives wrapped in the skill body (fails closed). Stage 3 checks these live.
  - Unknown tools are denied by default, so a host tool seen live but not yet listed is over-blocked: `update_steps` was denied in a verifier's run ([live-held-subagent.txt](2026-11-25-antigravity-host/evidence/stage-2/verify-fixes2/live-held-subagent.txt)). Stage 3's end-to-end run adds any it meets.
- Antigravity, from stage 3 ([report](2026-11-25-antigravity-host/evidence/stage-3/report.md), [review](2026-11-25-antigravity-host/evidence/stage-3/review.md)):
  - A file planted under a trusted `node` folder (`~/.nvm/versions/node/<v>/bin/node`) runs as Node with the plugin's path; like any script that reaches `~/.gemini/config` without naming it, it is inside the home guard's best-effort gap. The gap text doesn't name globs either.
  - The transcript folder (`~/.gemini/antigravity-cli/brain/`) isn't guarded, so a model that writes a fake `USER_INPUT` line could reset its own `Stop` count.
  - A finished subagent's wake-up gives the parent model turns past the cap, so a run can finish more stages than 8 continues would; JBIT sends no continue past 8.
  - The commit gate checks a report's form, not that the work was done: a model closed stages without making the change. True on every host.
  - In default (auto) mode, one allowed commit didn't land (likely `agy`'s sandbox); the README's accept-edits setting avoided it.
  - Copilot and Codex likely inject the same stale "held" text on an approving prompt, as Antigravity did before its fix; not changed, outside this plan.
  - A builder once ran `agy --version` and `--help` under the real home; `~/.gemini` was unchanged ([verify-2/10](2026-11-25-antigravity-host/evidence/stage-3/verify-2/10-real-gemini-and-cleanup.txt)).

## Standing decisions
- Standing decisions from earlier plans are in [decisions.md](../decisions.md).

## Shipped
- 2026-11-07 · Verification evidence: verify saves a per-check report and its output to `docs/evidence/stage-<n>/`, stage and autopilot link it, archiving carries it along, and the commit guard refuses to close a stage without it (keel 0.5.0–0.5.2) — [plan](2026-11-07-verification-evidence.md) · [evidence](2026-11-07-verification-evidence/evidence/)
- 2026-11-17 · Fan-out limit: `stage`, `autopilot` and `plan` follow a `CLAUDE.md` limit on agents at once and worktrees; README "Slower machines" (1.1.0, pushed) — [plan](2026-11-17-fan-out-limit.md) · [evidence](2026-11-17-fan-out-limit/evidence/)
- 2026-11-17 · Handoff overflow: role agents hand back 20 lines at most and say what they cut; the reviewer saves `review.md`; the verifier hands back its table for the main session to write `report.md` (1.2.0, pushed) — [plan](2026-11-17-handoff-overflow.md) · [evidence](2026-11-17-handoff-overflow/evidence/)
- 2026-11-17 · Restore 0.18.1 as 2.0.0: 0.18.1's plugin back, unchanged in behaviour, with a "Moving from 1.x" note and 1.2.0's verifier handback (2.0.0, pushed) — [plan](2026-11-17-restore-2-0-0.md) · [evidence](2026-11-17-restore-2-0-0/evidence/)
- 2026-11-20 · Copilot and Codex hosts: `hosts/build.mjs` generates `plugins/jbit-copilot/` and `plugins/jbit-codex/` from the Claude plugin, with the hook ported to a Node command hook, parity scenarios, and each host proven end to end from an isolated install (not yet pushed) — [plan](2026-11-20-copilot-codex-hosts.md) · [evidence](2026-11-20-copilot-codex-hosts/evidence/)
- 2026-11-23 · Screenshot evidence: a capture script in the verify skill (project Playwright, then a pinned cache install after the user's yes), before and after shots described by the verifier, the commit gate refusing a missing linked image, and the same-line evidence rule, on Claude Code, Copilot CLI and Codex CLI — [plan](2026-11-23-screenshot-evidence.md) · [evidence](2026-11-23-screenshot-evidence/evidence/)
- 2026-11-25 · Antigravity host: `hosts/build.mjs` generates `plugins/jbit-antigravity/`, a native `agy` plugin with the hook on the shared core, home guard, parity scenarios, and a headless UI stage closed live from an install by path (not yet pushed) — [plan](2026-11-25-antigravity-host.md) · [evidence](2026-11-25-antigravity-host/evidence/)
