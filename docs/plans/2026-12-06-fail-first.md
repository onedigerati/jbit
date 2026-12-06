# JBIT plan

## Goal
Add a fail-first rule for risky-logic checks, borrowed from the 100x-engineer-skill comparison. A check on logic that can be quietly wrong (money, dates, parsing, permissions, state machines) is marked `fail-first` in the plan. It counts as proven only once `jbit:verify` has shown its test failing on a planted defect and passing again once that defect is reverted, plus a short hand-planted mutation pass whose survivors are judged. Today verify only says "break it briefly if in doubt", and nothing records it. Done means:
- the plan, stage and verify skills require and record it;
- the commit hook refuses to close a stage whose `fail-first` checks have no red run, on all four hosts;
- an eval shows verify doing it;
- the suite, docs check, host tests, parity and validate stay green.

Evidence: [2026-12-06-fail-first/evidence/](2026-12-06-fail-first/evidence/)

## Baseline
2026-12-06 · at `6736e8a`: tests: 584 pass, 0 fail (`claude plugin test plugins/jbit`) · docs checks: 58 pass (`node --test plugins/jbit/tests/docs.check.mjs`) · capture checks: 49 pass, 11 skipped, no browser cache set (`node --test plugins/jbit/tests/capture.check.mjs`) · host tests: 178 pass (`node --test hosts/build.test.mjs hosts/copilot/hook.test.mjs hosts/codex/hook.test.mjs hosts/antigravity/hook.test.mjs`) · parity: 35 pass (`node --test hosts/parity/codex.test.mjs hosts/parity/copilot.test.mjs hosts/parity/antigravity.test.mjs`) · validate: passes (`claude plugin validate .`)

## Now
All stages done.
Agents: wide — confirmed 2026-12-06 14:43

## Stages
- [x] 1. Fail-first skills — plan marks, stage builds, verify plants, reverts and runs the mutation pass; README, field guide; rebuild hosts
- [x] 2. Fail-first gate — the commit hook refuses to close a stage while a `fail-first` check's report row links no red file in the stage folder ending in a non-zero exit; tests; parity on Copilot, Codex and Antigravity; live refusal through Claude Code
- [x] 3. Fail-first evals — eval cases: verify plants, records and reverts; a `gap` survivor is reported as fail; run with and without the plugin

## Decisions
- 2026-12-06 · Enforced in the skills and by a hook gate, not by skill text alone. Why: the user's pick; it matches how JBIT enforces evidence today.
- 2026-12-06 · The mutation pass is hand-planted. A project's own mutation tool may be used when the project declares one, and is never installed without the user's yes. JBIT ships no mutation script. Why: the user's pick; it works in any stack and adds no new script to secure and port.
- 2026-12-06 · Agents: wide, confirmed by the user in this session.
- 2026-12-06 · Agents: wide, re-confirmed by the user's own message starting autopilot ("Just build it: Autopilot, Wide, Outward.").
- 2026-12-06 · (pm) Scale: three stages, one plan; no charter. Why: two skills, one gate, one eval.
- 2026-12-06 · (pm) Only fail-first is in scope. Hash-based staleness, a judge from another vendor and a screen-size matrix wait for later plans. Why: the user went with the recommendation to start with fail-first.
- 2026-12-06 · (pm) Fail-first covers what the plan skill already calls logic that "can be quietly wrong" (money, dates, parsing, permissions), plus state machines, which `jbit:stage` already lists with them. Why: one list, already in the skills.
- 2026-12-06 · (pm) The marker sits in the proof: `(proof: test, fail-first)`. Verify copies the check as written, so the report row carries the marker, and the gate pairs rows with checks by it, not by matching their text. Why: the gate already counts rows; text matching would be brittle.
- 2026-12-06 · (pm) The gate requires the red file only. Mutation results live in the row and its file, and a `gap` survivor makes the row fail through verify. Why: a mutation count is a judgement call that a hook can't check fairly ([research](../research/mutation-operators-2026-12.md)).
- 2026-12-06 · (pm) 3–5 planted defects per check, each on a different decision and covering at least three operators: a boundary, a negated condition, a removed guard, a replaced return value, an arithmetic or off-by-one change, or a domain swap. Before planting a removed guard, check that the test inputs include the value the guard exists for. Why: the Google and PIT evidence, and the survivors in the 100x outside test ([research](../research/mutation-operators-2026-12.md)).
- 2026-12-06 · (pm) A project's mutation tool counts only when its manifest, lockfile or config declares it. The run is scoped to the changed files and capped at about 10 minutes, and falls back to hand-planting at the cap. `mutant` (Ruby) needs the user's word on its licence. Why: [research](../research/mutation-tools-2026-12.md).
- 2026-12-06 · (pm) Verify also saves `green-<check>.txt` (the passing rerun and both `git status` outputs) beside the red and mutation files. Why: the check asks verify to show the revert, and a file makes that showing reviewable; the gate still needs only the red file.
- 2026-12-06 · The user chose to replace the `~/.docker/contexts` symlink (Docker Desktop's WSL link to the Windows folder) with a plain copy, so `claude plugin eval` can run Bash-granting cases. Undo: `rm -r ~/.docker/contexts && ln -s /win/c/Users/ungac/.docker/contexts ~/.docker/contexts`. Why: the eval sandbox refuses a credential store with a symlink inside; the only context there (`desktop-linux`, a named pipe) isn't usable from WSL.
- 2026-12-06 · (pm) The gate also counts the checks `## Now` marks `fail-first` and refuses a report with fewer marked rows, and a red file backs one check only. Why: the security review showed a row that dropped or reworded its marker skipped the gate, and the plan's checks are already parsed ([review](2026-12-06-fail-first/evidence/stage-2/review.md)).
- 2026-12-06 · (pm) Stage 2's gate parses report and red-file text, so its own check is `fail-first`. Why: it is parsing logic that can be quietly wrong, the very kind this plan marks.
- 2026-12-06 · (pm) Stage 1 review fixes taken in the stage: verify reverts from a saved copy checked with `cmp`, compares `git status` outside `docs/evidence`, counts red only on an assertion failure, and may add a test to fix a `gap` (never while a defect is planted). Why: the old revert failed on uncommitted code, the usual case at verify time ([review](2026-12-06-fail-first/evidence/stage-1/review.md)).
- 2026-12-06 · (pm) Risk: stage 1 is skill text; stage 2 is `user input` (the hook parses plan and report text). Both get `jbit:review`, stage 2 with the security pass. Why: stage 1 changes what agents do to the user's code.

## Open questions
- From stage 3 ([report](2026-12-06-fail-first/evidence/stage-3/report.md), [review](2026-12-06-fail-first/evidence/stage-3/review.md)), deferred:
  - One with-plugin eval run missed the mutation-row grader after its fix and its trace wasn't kept; 5 later runs passed. Watch for it.
  - No grader catches a test edited mid-run and then restored, or a defect never planted (the code-restored graders pass a run that plants nothing); the gap case accepts a red file without checking its exit; trace graders see only Write, not Bash-written evidence.
  - One gap-case run planted its mutants in memory through a `node --import` loader, and planted 6, three on one line; nothing grades "each defect on a different decision".
  - The eval scaffolds write to the current directory without a guard and commit with the runner's git config.
  - `~/.docker/contexts` is now a plain copy; Docker Desktop may restore the link, which blocks Bash-granting evals again (undo command in Decisions).
- From stage 2 ([report](2026-12-06-fail-first/evidence/stage-2/report.md), [review](2026-12-06-fail-first/evidence/stage-2/review.md)), deferred:
  - Red files are read whole, so a huge `red-*.txt` or one linked to `/dev/zero` or a pipe can hang the hook (as `report.md` already can); `$.fs` has no bounded read.
  - Symlinked red files are followed; the gate only answers yes or no, so nothing leaks.
  - A red file tracked at HEAD but deleted from the working tree fails before the commit and passes after it.
  - A red file can pass from the working tree alone, untracked; requiring the commit or HEAD to hold it is your call.
  - The second verifier planted 6 defects, again over the skill's 3–5.
- From stage 1 ([report](2026-12-06-fail-first/evidence/stage-1/report.md), [review](2026-12-06-fail-first/evidence/stage-1/review.md)), deferred:
  - The second live run planted 6 defects where the skill says 3–5, and saved no per-mutant output behind its "killed" rows; stage 3's evals can check the count.
  - A session that dies with a defect still planted leaves it there; the saved copy makes recovery possible, but `jbit:resume` doesn't look for one.
  - Neither live run met an `equivalent` or `unproductive` survivor, or a declared mutation tool.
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
- The comparison's other borrowings, for a later plan: hash-based staleness for proven checks, an optional judge from another vendor on the Models line, and a screen-size matrix for UI stages — the user decides when.
- Candidate for a later plan, from the user (2026-12-06): a presented HTML version of each stage's evidence report, beside today's `report.md`, with the check table, the linked proof and the screenshots shown inline (for example a gallery, or before and after side by side). Today verify writes Markdown only and links the images.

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
- 2026-12-03 · Monorepo Playwright lookup: the capture script finds a workspace's own Playwright, bounded by the git top level; it names rejected links in miss messages; and it imports only `playwright-core` under a resolve guard (2.1.0, pushed) — [plan](2026-12-03-monorepo-playwright.md) · [evidence](2026-12-03-monorepo-playwright/evidence/)
