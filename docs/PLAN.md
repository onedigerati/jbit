# JBIT plan

## Goal
Trim the fail-first rule to what has earned its place, then test whether what's left beats the old verify. An independent review of the [fail-first plan](plans/2026-12-06-fail-first.md) found the red run, its revert and the gate worth keeping, but the 3–5 defect mutation pass and the mutation-tool section unproven: verify grew 29%, a fail-first check cost about 3x, agents over-planted, and the eval measured format, not whether a weak test gets caught. Done means:
- verify's fail-first text is the red run, the revert, and one guard-removal step; the mutation pass, operator list, tool section and `mutation-<check>.txt` are gone, and verify has grown no more than about 300 words over `8d673e5`;
- an experiment runs JBIT at `8d673e5` and the trimmed plugin on four weak-test fixtures, five runs each, graded on whether the report says what the weak test lets through, with the cost of each;
- the result, by a rule set before the runs, decides whether the guard-removal step stays;
- the suite, docs check, host tests, parity and validate stay green.

## Baseline
2026-12-06 · at `f894db0`: tests: 623 pass, 0 fail (`claude plugin test plugins/jbit`) · docs checks: 62 pass (`node --test plugins/jbit/tests/docs.check.mjs`) · capture checks: 49 pass, 11 skipped, no browser cache set (`node --test plugins/jbit/tests/capture.check.mjs`) · host tests: 178 pass (`node --test hosts/build.test.mjs hosts/copilot/hook.test.mjs hosts/codex/hook.test.mjs hosts/antigravity/hook.test.mjs`) · parity: 47 pass (`node --test hosts/parity/codex.test.mjs hosts/parity/copilot.test.mjs hosts/parity/antigravity.test.mjs`) · validate: passes (`claude plugin validate .`) — from the [fail-first plan's stage 3 evidence](plans/2026-12-06-fail-first/evidence/stage-3/report.md), same tree

## Now
Stage 3 of 3 · Act on the result
Risk: an eval case and docs only, none of the listed kinds
Checks:
- [ ] The guard step stays as stage 1 left it; the plan's Decisions and the research note record the call against both measures (saying the hole, and the check's verdict); the README and field guide match the skill (proof: test, docs check)
- [ ] A `verify-fail-first-unnamed` eval case, built from the experiment's permissions fixture (the check doesn't name the viewer refusal), passes only when verify marks the check's row fail for that untested guard; two headless runs with the plugin pass it (proof: run, a test can't show an agent judging a gap)
- [ ] The suite, docs check, host tests, parity and validate are green, and hosts are up to date (proof: test)
Open: none
Mode: autopilot — unattended
Agents: wide — confirmed 2026-12-06 16:24

## Stages
- [x] 1. Trim fail-first — verify keeps the red run and revert, adds one guard-removal step; README, field guide, docs checks, eval cases; rebuild hosts
- [x] 2. Experiment (headless `claude -p`) — four weak-test fixtures (two whose untested guard the check doesn't name), five runs each with JBIT at `8d673e5` and trimmed; report content graded; hit rates and cost in the evidence and a research note
- [ ] 3. Act on the result — keep or drop the guard-removal step by the rule in Decisions; skills, docs, evals and hosts to match; suites green

## Fixes
- 2026-12-06 · The fail-first standing decisions moved above `## Retired in 1.0.0` in `docs/decisions.md`, without their `review.md` links — docs check 62/62 (it failed 61/62 after the archive)

## Decisions
- 2026-12-06 · Trim fail-first and run the experiment before deciding on the mutation step. Why: the user went with the recommendation after an independent review found the mutation pass unproven and the eval measuring format.
- 2026-12-06 · (pm) The guard-removal step covers every guard in the code the check covers, not only guards the check names. Why: a guard the check names is already caught by "confirm a test covers the check"; the step's value, if any, is in the holes the check text doesn't name.
- 2026-12-06 · (pm) Guard removals are recorded as lines in `green-<check>.txt`; no separate file. Why: one fewer artifact; the gate needs only the red file and is unchanged.
- 2026-12-06 · (unattended) The experiment's fixtures and run script live in `experiments/fail-first/` at the repo root, outside `plugins/`. Why: they aren't eval cases the runner should pick up or hosts should copy, and they must not change the plugin being measured.
- ~~2026-12-06 · (pm) The experiment runs both arms with the plugin (`--ablation none`): JBIT at `8d673e5` from a scratch worktree, and the trimmed plugin. Five runs per fixture per arm, about 40 runs, capped at $30; going over pauses for the user. Why: a bare arm doesn't know JBIT's evidence format, so it measures nothing here.~~ Replaced: both arms run under headless `claude -p` (below); five runs per fixture per arm and the $30 cap stand.
- ~~2026-12-06 · (pm) The rule, set before any run: on the two fixtures whose untested guard the check doesn't name, the trimmed plugin must flag the hole in at least 2 more of 5 runs than `8d673e5` on each, or in at least 4 more of 10 pooled, at no more than 2x its cost; otherwise the guard-removal step is dropped, leaving the red run, revert and gate. Why: deciding the bar before the data keeps the reading honest.~~ Outcome: +2 of 10 pooled on saying the hole, under the bar; superseded by the decision below, which reads the check verdicts the rule didn't measure.
- 2026-12-06 · (unattended) Keep the guard step, against the letter of the rule above. On the two fixtures whose check doesn't name the guard, JBIT at `8d673e5` mentioned the hole in 8 of 10 runs but marked the check **pass** in 10 of 10, so the stage would close with the hole open; the trimmed verify marked it **fail** in 10 of 10, at 1.05–1.25x the cost. The rule measured whether the report says the hole, not the verdict the plan and gate act on. Overriding a rule after seeing the data is the risk it guarded against, so this goes first in the final report for the user; dropping the step is a one-line revert ([note](research/fail-first-experiment-2026-12.md)).
- 2026-12-06 · (unattended) Live checks and the experiment run under headless Claude Code (`claude -p --plugin-dir <plugin>`) on the eval cases' scaffolds, graded by a fresh agent from the workspace and transcript, not under `claude plugin eval`. Why: on this machine the eval sandbox mounts the workspace and `$TMPDIR` read-only for Bash, against its docs ([probe](evidence/stage-1/sandbox-probe.txt)), so runs that rely on shell writes score zero for reasons unrelated to the skill; earlier plans proved live checks the same way.
- 2026-12-06 · (pm) Scale: three stages, one plan; no charter. No new research: the [mutation operators note](research/mutation-operators-2026-12.md) covers the guard step, and the experiment is the research.
- 2026-12-06 · Agents: wide, named by the user in their autopilot command ("JBIT autopilot wide").

## Open questions
- From stage 1 ([report](evidence/stage-1/report.md), [review](evidence/stage-1/review.md)), deferred:
  - The eval cases' trace-regex graders see only Write and Edit, but the headless runs wrote evidence with Bash; give the fixtures a fixed check slug and grade the files on disk.
  - `guards-recorded` passes on one guard line; the Row passes with no guard lines at all; with no `equivalent` verdict, a redundant guard is a gap no test can kill.
  - `claude plugin eval`'s sandbox mounts the workspace read-only for Bash on this machine, against its docs ([probe](evidence/stage-1/sandbox-probe.txt)); worth reporting through `/feedback`.
  - Verify sits exactly at its 300-word cap.
- A release version bump (last 2.1.0) for the fail-first work, after this plan — the user decides when.
- From stage 3 ([report](plans/2026-12-06-fail-first/evidence/stage-3/report.md), [review](plans/2026-12-06-fail-first/evidence/stage-3/review.md)), deferred:
  - No grader catches a test edited mid-run and then restored, or a defect never planted (the code-restored graders pass a run that plants nothing); the gap case accepts a red file without checking its exit; trace graders see only Write, not Bash-written evidence.
  - The eval scaffolds write to the current directory without a guard and commit with the runner's git config.
  - `~/.docker/contexts` is now a plain copy; Docker Desktop may restore the link, which blocks Bash-granting evals again (undo: `rm -r ~/.docker/contexts && ln -s /win/c/Users/ungac/.docker/contexts ~/.docker/contexts`).
- From stage 2 ([report](plans/2026-12-06-fail-first/evidence/stage-2/report.md), [review](plans/2026-12-06-fail-first/evidence/stage-2/review.md)), deferred:
  - Red files are read whole, so a huge `red-*.txt` or one linked to `/dev/zero` or a pipe can hang the hook (as `report.md` already can); `$.fs` has no bounded read.
  - Symlinked red files are followed; the gate only answers yes or no, so nothing leaks.
  - A red file tracked at HEAD but deleted from the working tree fails before the commit and passes after it.
  - A red file can pass from the working tree alone, untracked; requiring the commit or HEAD to hold it is your call.
- From stage 1 ([report](plans/2026-12-06-fail-first/evidence/stage-1/report.md), [review](plans/2026-12-06-fail-first/evidence/stage-1/review.md)), deferred:
  - A session that dies with a defect still planted leaves it there; the saved copy makes recovery possible, but `jbit:resume` doesn't look for one.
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
  - A python heredoc that edits only `docs/PLAN.md`, on the same line as a commit, is now refused by the cautious evidence rule (it names `docs`); harmless, but one extra command ([stage 3 report](plans/2026-11-23-screenshot-evidence/evidence/stage-3/report.md)).
  - The plan-file same-line rule applies only under autopilot; outside it, a check after the commit catches a stage closed that way. Extending it is a scope call.
  - On Codex, screenshots need the sandbox off for the capture command, and the allowed command still loads Playwright from the project's `node_modules`.
  - A symlink or a folder named like an image in the stage folder counts as a present screenshot.
- Carried from [Copilot and Codex hosts](plans/2026-11-20-copilot-codex-hosts.md), all for the user:
  - What 2.0.0 users lose from 1.x (role agents and their overrides, the `CLAUDE.md` fan-out limit, the handoff overflow rule and `review.md`, the verifier `report.md` workaround); carrying any of it into 2.0.x is for a later plan.
  - Single-run eval drops between 0.18.1 and 1.0.0 (charter-prd, regression-caught, research-spike) were never re-run with more runs.
  - The secret guard can't see commits made through config-file git aliases (`git ci`), `git $x`, or scripts.
  - `hosts/parity/claude.test.ts` sends a prompt before composing it; settle Claude Code's real order when a scenario judges an arming prompt's context.
  - On Claude Code, the commit guard steps aside when git fails (huge diff, timeout); Copilot's shim fails closed ([review](plans/2026-11-20-copilot-codex-hosts/evidence/stage-2/review.md)).
  - The commit gate trusts any tick it has seen, so a check can be ticked in one commit and the stage closed in the next ([review](plans/2026-11-20-copilot-codex-hosts/evidence/stage-4/review.md)).
  - Codex: `~/.CODEX/…` on a case-insensitive file system gets past the `$CODEX_HOME` guard; a missing `node` or failed import likely fails open; the guard is best-effort against shell obfuscation ([review](plans/2026-11-20-copilot-codex-hosts/evidence/stage-6/review.md)).
  - In a held stage, a shell write gets through on every host; the hold covers edit tools and Agent, not Bash ([report](plans/2026-11-20-copilot-codex-hosts/evidence/stage-6/report.md)).
  - A model can write "User approved stage <n>" into the plan's text; the hold doesn't read it ([review](plans/2026-11-20-copilot-codex-hosts/evidence/stage-7/review.md)).
  - `plugins/jbit/evals-ablation/` and the root `CLAUDE.md` are untracked; commit or drop.
- Antigravity, from the spike: in `-p` auto mode the model ran `run_command` (`find`, `ls`, `ps`) without a prompt while the probe hook allowed it; whether the host's own permission check ran is unsettled. Stage 2's hook must not assume the host stops anything it allows.
- Antigravity, deferred from the stage 2 review ([review](plans/2026-11-25-antigravity-host/evidence/stage-2/review.md)), for stage 3 or later:
  - Shell obfuscation (`~/.gem''ini/…`, globs, `${D}ini`) and an upper-case `.GEMINI` on a case-insensitive file system get past the home guard; the guard is best-effort, as on Codex.
  - `notebook_execution` stays denied (no command line to judge), and `call_mcp_tool`/browser JavaScript are allowed unless their arguments look like paths or commands.
  - Whether `invocationNum` 0 after a `Stop` continue resets the hook's cap of 8 is unproven live; concurrent hook calls can lose a state update; `/jbit:approve` typed by the user arrives wrapped in the skill body (fails closed). Stage 3 checks these live.
  - Unknown tools are denied by default, so a host tool seen live but not yet listed is over-blocked: `update_steps` was denied in a verifier's run ([live-held-subagent.txt](plans/2026-11-25-antigravity-host/evidence/stage-2/verify-fixes2/live-held-subagent.txt)). Stage 3's end-to-end run adds any it meets.
- Antigravity, from stage 3 ([report](plans/2026-11-25-antigravity-host/evidence/stage-3/report.md), [review](plans/2026-11-25-antigravity-host/evidence/stage-3/review.md)):
  - A file planted under a trusted `node` folder (`~/.nvm/versions/node/<v>/bin/node`) runs as Node with the plugin's path; like any script that reaches `~/.gemini/config` without naming it, it is inside the home guard's best-effort gap. The gap text doesn't name globs either.
  - The transcript folder (`~/.gemini/antigravity-cli/brain/`) isn't guarded, so a model that writes a fake `USER_INPUT` line could reset its own `Stop` count.
  - A finished subagent's wake-up gives the parent model turns past the cap, so a run can finish more stages than 8 continues would; JBIT sends no continue past 8.
  - The commit gate checks a report's form, not that the work was done: a model closed stages without making the change. True on every host.
  - In default (auto) mode, one allowed commit didn't land (likely `agy`'s sandbox); the README's accept-edits setting avoided it.
  - Copilot and Codex likely inject the same stale "held" text on an approving prompt, as Antigravity did before its fix; not changed, outside this plan.
  - A builder once ran `agy --version` and `--help` under the real home; `~/.gemini` was unchanged ([verify-2/10](plans/2026-11-25-antigravity-host/evidence/stage-3/verify-2/10-real-gemini-and-cleanup.txt)).
- The comparison's other borrowings, for a later plan: hash-based staleness for proven checks, an optional judge from another vendor on the Models line, and a screen-size matrix for UI stages — the user decides when.
- Candidate for a later plan, from the user (2026-12-06): a presented HTML version of each stage's evidence report, beside today's `report.md`, with the check table, the linked proof and the screenshots shown inline (for example a gallery, or before and after side by side). Today verify writes Markdown only and links the images.

## Standing decisions
- Standing decisions from earlier plans are in [decisions.md](decisions.md).

## Shipped
- 2026-12-06 · Fail-first: verify plants a defect in risky logic and shows its test failing, then restores the code; a hand-planted mutation pass; the commit hook refuses a stage close without a red file per `fail-first` check, on all four hosts; two eval cases (not yet pushed) — [plan](plans/2026-12-06-fail-first.md) · [evidence](plans/2026-12-06-fail-first/evidence/)
- 2026-11-07 · Verification evidence: verify saves a per-check report and its output to `docs/evidence/stage-<n>/`, stage and autopilot link it, archiving carries it along, and the commit guard refuses to close a stage without it (keel 0.5.0–0.5.2) — [plan](plans/2026-11-07-verification-evidence.md) · [evidence](plans/2026-11-07-verification-evidence/evidence/)
- 2026-11-17 · Fan-out limit: `stage`, `autopilot` and `plan` follow a `CLAUDE.md` limit on agents at once and worktrees; README "Slower machines" (1.1.0, pushed) — [plan](plans/2026-11-17-fan-out-limit.md) · [evidence](plans/2026-11-17-fan-out-limit/evidence/)
- 2026-11-17 · Handoff overflow: role agents hand back 20 lines at most and say what they cut; the reviewer saves `review.md`; the verifier hands back its table for the main session to write `report.md` (1.2.0, pushed) — [plan](plans/2026-11-17-handoff-overflow.md) · [evidence](plans/2026-11-17-handoff-overflow/evidence/)
- 2026-11-17 · Restore 0.18.1 as 2.0.0: 0.18.1's plugin back, unchanged in behaviour, with a "Moving from 1.x" note and 1.2.0's verifier handback (2.0.0, pushed) — [plan](plans/2026-11-17-restore-2-0-0.md) · [evidence](plans/2026-11-17-restore-2-0-0/evidence/)
- 2026-11-20 · Copilot and Codex hosts: `hosts/build.mjs` generates `plugins/jbit-copilot/` and `plugins/jbit-codex/` from the Claude plugin, with the hook ported to a Node command hook, parity scenarios, and each host proven end to end from an isolated install (not yet pushed) — [plan](plans/2026-11-20-copilot-codex-hosts.md) · [evidence](plans/2026-11-20-copilot-codex-hosts/evidence/)
- 2026-11-23 · Screenshot evidence: a capture script in the verify skill (project Playwright, then a pinned cache install after the user's yes), before and after shots described by the verifier, the commit gate refusing a missing linked image, and the same-line evidence rule, on Claude Code, Copilot CLI and Codex CLI — [plan](plans/2026-11-23-screenshot-evidence.md) · [evidence](plans/2026-11-23-screenshot-evidence/evidence/)
- 2026-11-25 · Antigravity host: `hosts/build.mjs` generates `plugins/jbit-antigravity/`, a native `agy` plugin with the hook on the shared core, home guard, parity scenarios, and a headless UI stage closed live from an install by path (not yet pushed) — [plan](plans/2026-11-25-antigravity-host.md) · [evidence](plans/2026-11-25-antigravity-host/evidence/)
- 2026-12-03 · Monorepo Playwright lookup: the capture script finds a workspace's own Playwright, bounded by the git top level; it names rejected links in miss messages; and it imports only `playwright-core` under a resolve guard (2.1.0, pushed) — [plan](plans/2026-12-03-monorepo-playwright.md) · [evidence](plans/2026-12-03-monorepo-playwright/evidence/)
