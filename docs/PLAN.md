# JBIT plan

## Goal
Clean runs: whenever JBIT runs or has agents run tests (verify, stage, fix, autopilot), and whenever JBIT's own suites, evals and experiments run, they leave the machine as they found it. That means no stray temp files or folders, nothing new and untracked in the repo, and no dev servers, browsers, background processes or worktrees still running. It holds on all five hosts. Verify proves it with a before-and-after footprint and a `Cleanup:` line in each stage report. The hook refuses a stage close without that line, and at the end of a turn it warns about leftovers. Done means a new minor release on all five hosts, with the push left to the user.

## Baseline
2026-12-24 · `claude plugin test plugins/jbit`: 656 pass, 0 fail · `node --test plugins/jbit/tests/*.check.mjs`: 190 pass, 0 fail · `node --test 'hosts/**/*.test.mjs'`: 367 pass, 0 fail · temp folder and `git status --short --ignored` the same before and after all three runs · known leak: `experiments/fail-first/run.mjs:58` never removes its `ff-*` workspace and kills only its direct child on timeout

## Now
Stage 2 of 4 · Cleanup in the skills
Mode: autopilot — unattended, outward
Progress: stage 1 committed; scoping stage 2's checks
Risk: low (skill text, docs and an eval; no new runtime code beyond what stage 1 proved)
Agents: wide — confirmed 2026-12-24 10:53
Checks: to be written when the stage is scoped
Open: none

## Stages
- [x] 1. Footprint and own leaks — the plugin's `footprint.mjs` (snap and diff), with JBIT's own test, eval and experiment leaks fixed and proven with it
- [ ] 2. Cleanup in the skills — the cleanup rule and footprint step in verify, stage, autopilot and fix, with a temp-folder fallback on other hosts; resume finds crash leftovers; docs, host builds and a live eval
- [ ] 3. Hook backstop — the stage-close gate on the `Cleanup:` line, and an end-of-turn notice about new ignored files, on all five hosts through the shared core
- [ ] 4. Release — the next minor version on five hosts, changelog and docs; re-run the hand-proven checks; the push waits for the user

## Decisions
- 2026-12-21 · (pm) Archived the Grok Build host plan, whose goal was met ([plan](plans/2026-12-21-grok-build-host.md)); ten of its decisions that still bind went to [decisions.md](decisions.md). Why: all four stages closed with evidence.
- 2026-12-24 · Agents level `wide`, from the user ("optimize for parallel work", then picked wide). Each stage is cut into independent pieces (listed below) that run as builders in parallel, each in its own worktree.
- 2026-12-24 · The hook backstop is "gate + warn", from the user: refuse a stage close whose `report.md` has no `Cleanup:` line, and warn at the end of a turn about leftovers.
- 2026-12-24 · (pm) The interfaces are fixed now so stages 2 and 3 can build against them without waiting on each other. The report line is `Cleanup: <what was removed or stopped>`, or `Cleanup: nothing left`. Verify saves the footprint diff as `docs/evidence/stage-<n>/footprint.txt`, and keeps the before-snapshot in the scratchpad (or the run's temp folder). The script is `skills/verify/scripts/footprint.mjs`, with `snap <file>` and `diff <file>`, run only from the plugin's own path, like `capture.mjs`. Why: those three are the only points where the skills and the hook meet.
- 2026-12-24 · (pm) The end-of-turn warning covers only new git-ignored paths in the repo since the session's first prompt: at most 20, each named once, never a block. Temp folders, ports and processes are left to verify's footprint diff. Why: the shared engine runs only `git` (`hosts/core/engine.mjs:147`). Widening it to list `/tmp` or ports on every Stop would be a new guard surface and would use up the 25 s watchdog. New untracked files that aren't ignored are usually work in progress, not leftovers.
- 2026-12-24 · (pm) Cleanup removes only what this run made: anything that appears in the diff and was absent from the snap. Anything else it finds is reported, not removed. `jbit:resume` proposes removing a crash's leftovers and removes nothing without the user's go, keeping its pinned wording that other worktrees and branches are the user's. Why: deleting is hard to undo.
- 2026-12-24 · (pm) `footprint.mjs` reads ports and processes from `/proc` on Linux and `lsof` on macOS. Elsewhere it prints `ports: not supported here` and still diffs files. A process counts only when it is the user's own and its working directory is inside the project. Why: those are JBIT's tested platforms, and the working-directory test keeps the user's other apps out of the list.
- 2026-12-24 · (pm) Keep text added to the autopilot skill to a sentence that points at verify's rule. Why: Antigravity cuts a skill body at 24,000 bytes, and the generated autopilot is already 23,584.
- 2026-12-24 · (unattended) Counted the gaps verify found in the review's fixes as a new fix cycle, not round 4 of check 1's first one. Why: they were new code the review asked for. Check 1 had already passed.
- 2026-12-24 · One more fix round on check 2 (tests for the git error-text escape and the repo list cap), from the user ("go with recommendation") after autopilot paused on three failed rounds.
- 2026-12-24 · Fix the macOS user filters (`footprint.mjs:276`, `:326`), whose tests' fake `lsof` ignored `-u`, then re-verify check 2; if one more gap turns up, defer it and name it in the report instead of pausing. From the user ("1").
- 2026-12-24 · (pm) Round 10 found three more small gaps in check 2: macOS lsof `-a` (`footprint.mjs:326`) and the `\p{Co}`/`\p{Cn}` escapes (`:57`). I pinned them with tests and had an independent verifier confirm them (round 11, all five mutants killed) instead of deferring them. Why: each was a one-line test, and pinning them is cheaper than carrying them as open questions.
- 2026-12-24 · (pm) No research: nothing outside the repo changes this plan.
- 2026-12-24 · (pm) Parallel pieces per stage. Stage 1: (a) `footprint.mjs` and its check tests; (b) `run.mjs` cleanup, killing the process group, with a stub-`claude` test; (c) host test temp folders removed on signals, and the eval scaffold guard. Stage 2: (a) verify and fix; (b) stage and autopilot; (c) resume, README and field guide; (d) the `cleanup-after-tests` eval case. The host rebuild and docs-check pins run after the merge. Stage 3: (a) the gate in `evidenceDenial` and `landedFailure`, with unit tests; (b) the first-prompt snapshot and Stop notice; (c) parity scenarios and the `reportWith` fixture. Why: these touch separate files.

## Open questions
- From stage 1: `capture.check.mjs` "dialogs: a confirm in a popup…" failed once in two separate full runs, then passed on rerun; it looks flaky under load. An unexpected internal error in `footprint.mjs` prints its stack without escaping (a test pins the stack).
- Today's empty `/tmp/copilot-<uuid>` folders: no JBIT code makes them, so they are probably the Copilot CLI's own. Stage 1 can confirm with a footprint run around the Copilot host tests. If they are the CLI's, it's a note for the user, not JBIT's fix.
- Stage 2 will add a `Cleanup:` line to new stage reports. Should old reports in `docs/plans/*/evidence/` also get one? Default: no. The gate reads only the stage being closed. For the user to decide; it doesn't block anything.
- From stage 4's verify (older layout): at 390px the field guide's commands table runs off the right edge (the `/jbit:fix` row's text is cut).
- From stage 3's review, deferred (not Grok's): on Antigravity a "holding before" notice queued by the last turn's Stop can still reach the model after the user's approval (`hosts/antigravity/handler.mjs` passes earlier notices on after recomposing), as it did on Grok before stage 3's fix in `hosts/grok/handler.mjs`; moving that drop into `hosts/core` would fix both hosts.
- From stage 2's review, deferred (not Grok-specific or needs a live check):
  - Found after check 6's attack set was frozen (re-run 7), none of which bash runs as a write today: `((cp … ${x%))} ) )`, `for ((cp …;;))`, `((cp … | true))`, `\for ((…;…))`, `for"" ((…;…))`, `echo "a\"; cp …`; and no test pins the "refused outright" rule after keywords (`if`, `while`, `!`) or inside `for ((`. Worth a hardening pass; the `workspace` sandbox is the barrier.
  - No fresh adversarial search was run on the round-2 Grok guard (the reviewer was stopped by safeguards). The user can run `/security-review` on the stage before release.
  - The commit gate and outward hold read `git commit` and `git push` by name on every host, so a git alias (`git config alias.c commit && git c`), `git commit-tree` and `git send-pack` get past them (stage 2's security re-review).
  - On Grok, a commit assembled from input (`echo commit -m x | xargs git`) gets past the commit gate when autopilot isn't armed (armed, the core refuses it); same class as the alias gap above.
  - On Grok a write to the project's `.claude/settings.json` isn't guarded; whether a project setting can switch JBIT's Grok hooks off is untested.
  - Antigravity's `writesProtected` shell guard has the same structure as Grok's had, so globbed or escaped paths (`~/.gem?ni/config/…`) likely get past it. Port stage 2's fix to `hosts/antigravity/map.mjs`.
  - The shared core's state is read-modify-write with no lock (`hosts/core/engine.mjs`), so parallel tool batches can lose notices on any host. Grok's once-per-prompt context is claimed atomically; the rest isn't.
  - Whether Grok delivers a scheduled (cron) prompt as a plain `UserPromptSubmit`, which the hook would read as the user's own command. Needs a live check; stage 3 can test it if the budget allows.
  - On every host a held stage doesn't stop shell writes to project files (`echo x > src/login.ts`), and a nested `grok -p` starts its own session with no hold.
- After stage 3's live runs, end the throwaway Grok sign-in (`grok logout` with the throwaway `HOME`, or revoke the session on cursor.com) and delete `scratchpad/grok` and `/tmp/grok-file-lock-<uid>/`. Deleting files alone doesn't end the session on the server. PM, at the plan's end (stage 1 security review).
- From stage 1's review ([review](plans/2026-12-13-field-guide-pages/evidence/stage-1/review.md)), deferred, for the user:
  - The guide loads Google Fonts, so each visitor's IP and User-Agent go to Google; self-hosting the fonts would end it.
  - `main` has no branch protection and the `github-pages` environment no required reviewers, so anyone who can push to `main` changes the public site.
- From stage 1's review ([review](plans/2026-12-11-long-run-hardening/evidence/stage-1/review.md)), deferred:
  - A new session that starts after a commit that reworded checks without closing the stage seeds from HEAD, so it misses that reword. This is the HEAD fallback the plan decided on; closing the gap would mean seeding from the commit that first put the stage in `## Now`.
  - Outside autopilot the post-run gate doesn't run, so `sed -i … PLAN.md && git commit -am` gets past the gate, which reads the plan before `sed` changes it. The open-checks gate already has the same gap.
- From stage 2's review ([review](plans/2026-12-11-long-run-hardening/evidence/stage-2/review.md)), deferred:
  - A plan saved with CRLF line endings loses its Mode line and every check, so the close gate sees no checks. This comes from older regexes, not this plan.
  - `jbit:resume` now runs the quick test command `CLAUDE.md` names before the user says go. A hostile repo with a planted evidence report could use that to run a command. Stage and verify already run the project's tests, but the `JBIT models:` line in `CLAUDE.md` waits for the user's word. Your call. — taken on by stage 1: only a confirmed `JBIT test:` command runs.
  - Every worktree merge commit lands after the last report, so the quick check runs again after each merge. It only costs time.
- From stage 3's review ([review](plans/2026-12-11-long-run-hardening/evidence/stage-3/review.md)), deferred: the browser tests never open a dialog during load or after the steps, so `at load` and `after steps` are proven only by a fake-page unit test.
- From stage 4's review ([review](plans/2026-12-11-long-run-hardening/evidence/stage-4/review.md)), deferred: no parity scenario checks that a future-dated decision is ignored (only a unit test does), and none reads the first-seen record kept in session state (the scenarios seed it from the last commit), so a host that lost that state between hook calls would go unnoticed.
- Next to stage 2, not in scope: `jbit:resume` doesn't look for a defect a dead session left planted (from the fail-first plan below). It could join stage 2 if you want it.
- From stage 3 of [HTML evidence report](plans/2026-12-06-html-evidence-report.md) ([review](plans/2026-12-06-html-evidence-report/evidence/stage-3/review.md)), deferred: an Antigravity compound command can plant a symlink in an earlier step (`tar xf`, `unzip`) that the report then writes through, as for capture; the Codex and Antigravity hooks refuse `2>&1`, `| tail` and `cd <proj> &&` around the installed scripts, and Codex calls a read-only chain a write; no hook stops a project's own `scripts/report.mjs`, only the skill text.
- From stage 2 of [HTML evidence report](plans/2026-12-06-html-evidence-report.md) ([review](plans/2026-12-06-html-evidence-report/evidence/stage-2/review.md), [report](plans/2026-12-06-html-evidence-report/evidence/stage-2/report.md)), deferred: nested lists in the pages render flat; a line of 2 million `[` takes about 4 s to render; a plan with two `## Decisions` headings shows the first only, untested; the verifier counted `if (r) set.add(r)` null filters (`report.mjs` stage and plan) as not guards (they neither throw nor return), where stage 2's first round failed a redundant `r &&` as a gap — the guard step has no rule for that shape.
- From stage 1 of [HTML evidence report](plans/2026-12-06-html-evidence-report.md) ([review](plans/2026-12-06-html-evidence-report/evidence/stage-1/review.md)), deferred: a hard link inside a stage folder can show a same-filesystem file inline (`realpath` can't see it); `realpath`, `stat` and `open` run separately, so a raced symlink swap could slip in.
- From stage 1 ([report](plans/2026-12-06-fail-first-trim/evidence/stage-1/report.md), [review](plans/2026-12-06-fail-first-trim/evidence/stage-1/review.md)), deferred:
  - The eval cases' trace-regex graders see only Write and Edit, but the headless runs wrote evidence with Bash; give the fixtures a fixed check slug and grade the files on disk.
  - `guards-recorded` passes on one guard line; the Row passes with no guard lines at all; with no `equivalent` verdict, a redundant guard is a gap no test can kill.
  - `claude plugin eval`'s sandbox mounts the workspace read-only for Bash on this machine, against its docs ([probe](plans/2026-12-06-fail-first-trim/evidence/stage-1/sandbox-probe.txt)); worth reporting through `/feedback`.
  - Verify sits exactly at its 300-word cap.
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

## Standing decisions
- Standing decisions from earlier plans are in [decisions.md](decisions.md).

## Shipped
- 2026-12-21 · Grok Build host: `hosts/build.mjs` generates `plugins/jbit-grok/`, a native `grok` plugin on the shared core with the commit gate, secret guard, edit and subagent holds, `## Now` through `PostToolUse`, autopilot carry-on through `Stop` and a `~/.grok` guard backed by the pinned `workspace` sandbox; a live headless UI stage close and live refusals on Grok; parity on five hosts; README and field guide (2.5.0, pushed 2026-12-21; field guide deployed) — [plan](plans/2026-12-21-grok-build-host.md) · [evidence](plans/2026-12-21-grok-build-host/evidence/)
- 2026-12-19 · Stopped, not shipped: Test gate, CI gate, deny rules and sandbox — stages 1 and 3 verified, stage 2 built; the user chose not to proceed over the overhead (per-session confirmation, a re-run per close). Kept on branch `test-gate-ci-deny` — [plan](plans/2026-12-19-test-gate-ci-deny.md)
- 2026-12-17 · Fix before and after: `jbit:fix` takes before and after screenshots of a UI change, compares them and names both folders; a live headless fix on a sample app; on all four hosts (2.4.0, not pushed) — [plan](plans/2026-12-17-fix-before-after.md) · [evidence](plans/2026-12-17-fix-before-after/evidence/)
- 2026-12-13 · Field guide on Pages: a GitHub Actions workflow publishes only `docs/field-guide.html` to `https://onedigerati.github.io/jbit/` when it changes on `main`, and the README links it — [plan](plans/2026-12-13-field-guide-pages.md) · [evidence](plans/2026-12-13-field-guide-pages/evidence/)
- 2026-12-11 · Long-run hardening: the hook refuses a stage close whose checks were reworded or removed without a dated decision quoting them; stage and resume run a quick check when commits landed since the last evidence; resume lists builder worktrees; an optional `Progress:` line; `capture.mjs` logs and drives browser dialogs; on all four hosts (2.3.0, pushed) — [plan](plans/2026-12-11-long-run-hardening.md) · [evidence](plans/2026-12-11-long-run-hardening/evidence/)
- 2026-12-06 · HTML evidence report: `report.mjs` in the verify skill renders each stage's `report.md` to `report.html` and the finished plan to `docs/evidence/index.html`, screenshots linked locally, on all four hosts (2.2.0, pushed) — [plan](plans/2026-12-06-html-evidence-report.md) · [evidence](plans/2026-12-06-html-evidence-report/evidence/)
- 2026-12-06 · Fail-first trim: verify's fail-first step cut to the red run, revert and one guard step (mutation pass and tool section removed); an experiment against JBIT at `8d673e5` found the old verify passing checks with an untested, unnamed guard 10 of 10, which the guard step fails; a new eval case for it (2.2.0, pushed) — [plan](plans/2026-12-06-fail-first-trim.md) · [evidence](plans/2026-12-06-fail-first-trim/evidence/)
- 2026-12-06 · Fail-first: verify plants a defect in risky logic and shows its test failing, then restores the code; a hand-planted mutation pass; the commit hook refuses a stage close without a red file per `fail-first` check, on all four hosts; two eval cases (2.2.0, pushed) — [plan](plans/2026-12-06-fail-first.md) · [evidence](plans/2026-12-06-fail-first/evidence/)
- 2026-11-07 · Verification evidence: verify saves a per-check report and its output to `docs/evidence/stage-<n>/`, stage and autopilot link it, archiving carries it along, and the commit guard refuses to close a stage without it (keel 0.5.0–0.5.2) — [plan](plans/2026-11-07-verification-evidence.md) · [evidence](plans/2026-11-07-verification-evidence/evidence/)
- 2026-11-17 · Fan-out limit: `stage`, `autopilot` and `plan` follow a `CLAUDE.md` limit on agents at once and worktrees; README "Slower machines" (1.1.0, pushed) — [plan](plans/2026-11-17-fan-out-limit.md) · [evidence](plans/2026-11-17-fan-out-limit/evidence/)
- 2026-11-17 · Handoff overflow: role agents hand back 20 lines at most and say what they cut; the reviewer saves `review.md`; the verifier hands back its table for the main session to write `report.md` (1.2.0, pushed) — [plan](plans/2026-11-17-handoff-overflow.md) · [evidence](plans/2026-11-17-handoff-overflow/evidence/)
- 2026-11-17 · Restore 0.18.1 as 2.0.0: 0.18.1's plugin back, unchanged in behaviour, with a "Moving from 1.x" note and 1.2.0's verifier handback (2.0.0, pushed) — [plan](plans/2026-11-17-restore-2-0-0.md) · [evidence](plans/2026-11-17-restore-2-0-0/evidence/)
- 2026-11-20 · Copilot and Codex hosts: `hosts/build.mjs` generates `plugins/jbit-copilot/` and `plugins/jbit-codex/` from the Claude plugin, with the hook ported to a Node command hook, parity scenarios, and each host proven end to end from an isolated install (not yet pushed) — [plan](plans/2026-11-20-copilot-codex-hosts.md) · [evidence](plans/2026-11-20-copilot-codex-hosts/evidence/)
- 2026-11-23 · Screenshot evidence: a capture script in the verify skill (project Playwright, then a pinned cache install after the user's yes), before and after shots described by the verifier, the commit gate refusing a missing linked image, and the same-line evidence rule, on Claude Code, Copilot CLI and Codex CLI — [plan](plans/2026-11-23-screenshot-evidence.md) · [evidence](plans/2026-11-23-screenshot-evidence/evidence/)
- 2026-11-25 · Antigravity host: `hosts/build.mjs` generates `plugins/jbit-antigravity/`, a native `agy` plugin with the hook on the shared core, home guard, parity scenarios, and a headless UI stage closed live from an install by path (not yet pushed) — [plan](plans/2026-11-25-antigravity-host.md) · [evidence](plans/2026-11-25-antigravity-host/evidence/)
- 2026-12-03 · Monorepo Playwright lookup: the capture script finds a workspace's own Playwright, bounded by the git top level; it names rejected links in miss messages; and it imports only `playwright-core` under a resolve guard (2.1.0, pushed) — [plan](plans/2026-12-03-monorepo-playwright.md) · [evidence](plans/2026-12-03-monorepo-playwright/evidence/)
