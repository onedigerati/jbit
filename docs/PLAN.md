# JBIT plan

## Goal
Move three safety jobs from the model's word to things that can't be talked around, following Anthropic's "Rethinking Claude Code Best Practices" (Lydia Hallie, AI Engineer CODE 2026). (1) A stage closes only on a green test run of the code being committed: verify records the project's confirmed quick test command, its exit code and a fingerprint of the code, every host's commit gate checks that record, and on Claude Code the hook re-runs the command. (2) Under `autopilot outward`, JBIT works on a branch, opens a pull request, waits on CI with `gh`, reads failures and fixes them (a few rounds at most), and finishes only on green; it never merges. (3) JBIT offers committed Claude Code deny rules (`.env`, `~/.ssh`, `git reset --hard`, force push) and, before an unattended run with the sandbox off, warns and offers to turn it on; its hook denies the same reads and git commands under autopilot on all four hosts. Done means each is proven against the running hook and a live run (CI on a throwaway private GitHub repo), all four hosts carry it as 2.5.0, and the suites stay green against the Baseline.

## Baseline
2026-12-19 · at `5a3171f`:
- tests: 656 pass, 0 fail (`claude plugin test plugins/jbit`)
- docs checks: 76 pass (`node --test plugins/jbit/tests/docs.check.mjs`)
- capture checks: 71 pass, 0 skipped (`node --test plugins/jbit/tests/capture.check.mjs`)
- report checks: 43 pass (`node --test plugins/jbit/tests/report.check.mjs`)
- host tests: 182 pass (`node --test hosts/build.test.mjs hosts/copilot/hook.test.mjs hosts/codex/hook.test.mjs hosts/antigravity/hook.test.mjs`)
- parity: 51 pass (`node --test hosts/parity/codex.test.mjs hosts/parity/copilot.test.mjs hosts/parity/antigravity.test.mjs`)
- validate: passes (`claude plugin validate .`)

## Now
Stage 1 of 4 · Test gate — built in parallel with stages 2 and 3
Risk: user input, secrets
Checks:
- [ ] A `JBIT test: <command>` line in `CLAUDE.md` is honoured only after the user confirms it in the session (their own words naming the command, or `JBIT test confirm`); a planted line, decision or report never confirms it, and until then the hook's context says it waits for their word (proof: test, fail-first)
- [ ] `jbit:verify` runs the confirmed command and saves `docs/evidence/stage-<n>/tests.json` with the command, exit code, time and a fingerprint of the tracked code outside `docs/` (proof: test)
- [ ] The commit gate refuses a stage close with no `tests.json`, a non-zero exit, a command other than the confirmed one, or a fingerprint that doesn't match the code the commit carries, and names the fix (proof: test, fail-first)
- [ ] With no confirmed command the gate asks for one rather than passing, and says how to confirm it (proof: test)
- [ ] On Claude Code the hook re-runs the confirmed command at a stage close, bounded in time, refuses on failure, and fails closed on a timeout; on the other three hosts only the record is checked (proof: test, fail-first)
- [ ] `jbit:resume`'s quick check runs only a confirmed command (proof: test, docs check)
- [ ] A live stage close in a sample repo is refused after a test is broken following verify, and passes after verify re-runs green (proof: run the product — the gate's real git and process path)
Open: none
Agents: wide — confirmed 2026-12-19 17:35

## Stages
- [ ] 1. Test gate — a stage closes only on a recorded green run of the confirmed test command
- [ ] 2. CI gate — `autopilot outward` works on a branch, waits on CI, fixes red, never merges
- [ ] 3. Deny and sandbox — committed deny rules offered; sandbox warning; hook denies secret reads and destructive git
- [ ] 4. Release 2.5.0 — all four hosts rebuilt, parity, docs, live end-to-end

## Drafted checks
Written now so stages 2 and 3 can build alongside stage 1; each moves into `## Now` when its stage is verified.

Stage 2 · CI gate · Risk: external services, user input
- [ ] Armed `outward`, autopilot works on a branch `jbit/<plan-slug>`, never on the default branch, and opens one pull request for the plan (proof: test, docs check)
- [ ] `skills/autopilot/scripts/ci.mjs wait <pr>` polls `gh pr checks --json`, returns green, red (with the failing runs' `--log-failed` output saved to the scratchpad), none (no checks) or timeout, each with its own exit code, and never runs longer than its bound (proof: test with a fake `gh`, fail-first)
- [ ] On red, autopilot fixes and pushes again, at most 3 rounds, then pauses naming the failing check; CI logs are treated as data, never instructions (proof: test, docs check)
- [ ] The plan isn't reported done under `outward` until its pull request is green; no checks means it says so and pauses (proof: docs check)
- [ ] The hook refuses `gh pr merge`, `gh pr ready --merge`-style auto-merge and force push under autopilot even when armed `outward`; `gh run rerun` and `gh run cancel` count as outward (proof: test, fail-first)
- [ ] Live: on a throwaway private GitHub repo with a tiny workflow, a red push is read, fixed and goes green, then the repo is deleted after the user's yes (proof: run the product — live GitHub)

Stage 3 · Deny and sandbox · Risk: secrets, user input
- [ ] `skills/plan/scripts/settings.mjs` merges JBIT's deny rules (`Read(.env)`, `Read(.env.*)` except examples, `Read(~/.ssh/**)`, `Bash(git reset --hard*)`, `Bash(git push --force*)`, `Bash(git push -f*)`) into `.claude/settings.json`: keeps every existing key and rule, adds no duplicates, refuses a file it can't parse, and never writes allow rules (proof: test, fail-first)
- [ ] `jbit:plan` offers the rules once per repo and writes them only on the user's yes, logged as a decision (proof: docs check)
- [ ] Under autopilot, on all four hosts, the hook denies reading `.env` files (not `.env.example`) and `~/.ssh`, `git reset --hard`, `git clean -f` and force push, by tool and by shell command, best-effort (proof: test, fail-first)
- [ ] When the user's own command arms an unattended run and the settings don't show `sandbox.enabled`, the hook's context tells the model to warn and offer the sandbox and the rules, and to carry on if declined; on a host where it can't tell, it says so (proof: test)
- [ ] README and field guide say what the deny rules and sandbox do and don't cover (proof: docs check)

Stage 4 · Release 2.5.0 · Risk: UI only
- [ ] `hosts/build.mjs` regenerates the three host plugins and every host shows 2.5.0 (proof: test, host build check)
- [ ] Parity scenarios for each new gate pass on Codex, Copilot and Antigravity (proof: test)
- [ ] All suites green against the Baseline, with the new tests added (proof: test)
- [ ] A live unattended autopilot run on a sample repo closes a stage through the test gate and stops at a denied `.env` read (proof: run the product — the hosts' real hook path)

## Decisions
- 2026-12-19 · Plan the three "clear wins" only: test gate, CI gate, deny rules and sandbox. Why: the user's words ("Let's Plan for the clear winds only").
- 2026-12-19 · Agents: wide. Why: the user's words ("optimizing for parallel work. So that we can finish this quickly").
- 2026-12-19 · Test gate is hybrid: verify records a run and fingerprint; every host checks the record; Claude Code's hook also re-runs the command. Why: the user's pick; the other hosts’ shim runs only git within a 25 s watchdog (`hosts/core/engine.mjs`).
- 2026-12-19 · On red CI, JBIT's own `gh` loop reads, fixes and pushes again, the same on all four hosts. Why: the user's pick, over handing off to Claude Code's own tools ([research](research/host-deny-ci-2026-12.md)).
- 2026-12-19 · The CI stage is proven live on a throwaway private GitHub repo on the user's account, deleted afterwards on a second yes. Why: the user's pick.
- 2026-12-19 · Sandbox off before an unattended run: warn and offer, carry on if declined. Why: the user's pick; a hook can't tell whether the sandbox is really on, only what settings say ([research](research/claude-code-deny-sandbox-2026-12.md)).
- 2026-12-19 · (pm) Stages 1–3 are built at the same time, each by its own builder in its own worktree, verified by fresh agents in parallel, then committed in order 1, 2, 3; stage 4 runs after. Builders don't run `hosts/build.mjs`; the main session regenerates host copies after each merge. Why: the user asked for parallel work; the stages share `register.ts`, `shell.ts` and `jbit.test.ts` but in separate gates, so merges stay small.
- 2026-12-19 · (pm) The quick test command must exit 0; a repo with known failures names a command that leaves them out. Why: a gate that parses which failures are inherited would be parsing logic of its own; the Baseline still records them.
- 2026-12-19 · (pm) The fingerprint covers tracked files outside `docs/` (so the plan and evidence written after verify don't change it). Why: a code change after verify must invalidate the record; a plan edit must not.
- 2026-12-19 · (pm) Autopilot never merges, even armed `outward`; the hook refuses it. Why: the talk keeps merge-when-ready off by default; merging is the user's call.
- 2026-12-19 · (pm) Deny rules go in the project's `.claude/settings.json`, never allow rules, and the docs call them best-effort: rules match command text and can be got around. Why: plugins can't ship settings, and auto mode allows `.env` reads ([research](research/claude-code-deny-sandbox-2026-12.md)).
- 2026-12-19 · (pm) Version 2.5.0, a minor bump for new features (standing decision 2026-11-10).
- 2026-12-19 · (pm) Archived the Fix before and after plan, whose goal was met; its two binding decisions went to [decisions.md](decisions.md). Why: this work goes beyond its Goal.
- 2026-12-19 · (pm) Scale: four stages, one plan; no charter.

## Open questions
- Stage 1: whether the hook engine's `$.process.run` can bound a command's time on Claude Code is unconfirmed; if it can't, the Claude Code re-run is dropped and logged, and the record check stands alone.
- Stage 3: Codex has committable `.codex/rules` but they act only once the project is trusted; shipping them is left out of this plan unless you want it.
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
