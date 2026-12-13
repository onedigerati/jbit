# JBIT plan

## Goal
Harden JBIT for long runs, with four gaps found by comparing it with Anthropic's "Effective harnesses for long-running agents" ([note](../research/long-running-harnesses-2026-12.md)):
- **Checks stay as approved.** The hook remembers each stage's checks as it first saw them. It refuses a close where one was reworded or removed, unless a dated decision quotes it.
- **No building on a broken tree.** `jbit:stage` and `jbit:resume` run a quick check when commits have landed since the last stage's evidence, and deal with a break first.
- **Crash recovery.** `jbit:resume` lists builder worktrees and unmerged branches, and `## Now` can carry a `Progress:` line that the stage keeps current.
- **Dialogs in evidence.** `capture.mjs` logs every browser dialog and lets a step accept or dismiss one.

Done means:
- all four ship from the Claude Code plugin and the Copilot, Codex and Antigravity packages;
- the suite, docs check, capture checks, host tests, parity and validate stay green against the Baseline.
Evidence: [2026-12-11-long-run-hardening/evidence/](2026-12-11-long-run-hardening/evidence/)

## Baseline
2026-12-11 · at `9067946`:
- tests: 622 pass, 1 fail (`claude plugin test plugins/jbit`). The failure is "long pathological lines parse in well under 100 ms": the `cat <<A; ` line takes about 136 ms on this machine, the same on three runs. It's timing, not behaviour.
- docs checks: 67 pass (`node --test plugins/jbit/tests/docs.check.mjs`)
- capture checks: 49 pass, 11 skipped, no browser cache set (`node --test plugins/jbit/tests/capture.check.mjs`)
- host tests: 182 pass (`node --test hosts/build.test.mjs hosts/copilot/hook.test.mjs hosts/codex/hook.test.mjs hosts/antigravity/hook.test.mjs`)
- parity: 47 pass (`node --test hosts/parity/codex.test.mjs hosts/parity/copilot.test.mjs hosts/parity/antigravity.test.mjs`)
- validate: passes (`claude plugin validate .`)

## Now
All stages done. 2.3.0 released on all four hosts.
Agents: wide — confirmed 2026-12-11 14:11

## Stages
- [x] 1. Check-change gate — the hook remembers each stage's first-seen checks and refuses a close that reworded or removed one without a dated decision quoting it; tests
- [x] 2. Smoke and resume — stage and resume run a quick check when commits landed since the last evidence and deal with a break first; resume lists worktrees and unmerged branches; an optional `Progress:` line in `## Now` the parser never misreads; README and field guide
- [x] 3. Dialogs in capture — `capture.mjs` logs every dialog (type, message, action) with Playwright's defaults kept, and a step can accept or dismiss them; a bad value is refused; tests with the local fixture
- [x] 4. All four hosts — rebuilt Copilot, Codex and Antigravity packages, a parity scenario for the gate on every host, a live headless close on Claude Code, and the earlier stages' hand-proven checks re-run

## Fixes
- 2026-12-11 · The timing tests (four in `jbit.test.ts`, one in `report.check.mjs`) compare against a reference workload measured on the same machine in the same run, not a fixed 100 ms or 500 ms; a run over budget is retried twice before it counts — both suites green idle and twice under 24 busy processes, and a 3 s run fails ("3002 ms, budget 600 ms")

## Decisions
- 2026-12-11 · Plan all four improvements from the review of the harness article. Why: the user's request ("jbit plan all four"), after the review ranked the check-change gate highest ([note](../research/long-running-harnesses-2026-12.md)).
- 2026-12-11 · Agents: wide. Why: the user confirmed it in this session.
- 2026-12-11 · Ship on all four hosts. Why: the user's pick.
- 2026-12-11 · A reworded or removed check blocks the close unless it's logged; a warning alone isn't enough. Why: the user's pick.
- 2026-12-11 · Include the optional `Progress:` line in `## Now`. Why: the user's pick.
- 2026-12-11 · (pm) A change is logged by a dated line under `## Decisions` that contains the check's first-seen text, compared with case, markdown and spacing ignored. The denial prints a line to fill in: `- <date> · Stage <n> check changed: "<first-seen text>" → "<new text or removed>" — <why>`. Why: checks have no IDs, and the old wording is what a reader of the decision needs anyway.
- 2026-12-11 · (pm) A change means a first-seen check text that no longer appears among the stage's checks; ticks, order and new checks don't count. Why: ticking is the normal path, and an added check only raises the bar.
- 2026-12-11 · (pm) A session that never saw the stage takes its first-seen checks from the stage's `## Now` at HEAD, when HEAD's `## Now` holds that stage; otherwise the rule doesn't apply. Why: it matches how the gate already falls back (`committedChecks`), and a plan written and closed in one uncommitted change has nothing earlier to compare with.
- 2026-12-11 · (pm) The quick check runs when commits have landed since the last commit that touched a stage's `docs/evidence/stage-<k>/report.md`. It uses the quick test command named in `CLAUDE.md`, else the suite. A break is fixed and logged, or reported to the user, before any build. Why: a stage commit always closes on green, so only later commits (a `jbit:fix`, hand edits, dependency bumps) can break the tree.
- 2026-12-11 · (pm) Dialog defaults stay as Playwright's: dismiss, with `beforeunload` accepted. A step takes `"dialog": "accept" | "dismiss"` and an optional `"promptText"`, applied to the dialogs that step opens. The details go in `capture.mjs`'s help, and verify's skill text gains no more than its 9 spare words. Why: existing evidence doesn't change, a handler must settle every dialog or the page hangs ([note](../research/playwright-dialogs-2026-12.md)), and verify sits near its word cap.
- 2026-12-11 · (pm) Stage 4 proves the other hosts through parity scenarios, with a live headless run on Claude Code only. Why: every host runs the same `register.ts` through `hosts/core/dispatch.mjs`, and earlier plans proved each host's dispatch live.
- 2026-12-11 · (pm) Scale: four stages, one plan; no charter. Research: the article note and the Playwright dialogs note; nothing else outside the repo changes this plan.
- 2026-12-11 · (pm) The Baseline's timing test is left as it is. Why: it measures this machine's speed, and changing its budget is outside this plan.
- 2026-12-11 · Autopilot, unattended and outward, with Agents: wide. Why: the user's own command ("jbit autopilot wide outward").
- 2026-12-11 · (pm) The first-seen record is seeded from HEAD's `## Now` when it holds the stage, else from the working tree, at the session's first look. Why: a session whose first look is the commit call itself would otherwise record the reworded text and pass on the retry. Side effect: refining a stage's checks after the first look, even before any commit, needs a decision line too.
- 2026-12-11 · (pm) When the closing commit moves `## Now` past the stage, the gate compares against the session's last look at it; with no look, it skips the comparison. A `## Now` that still names the stage with no checks counts as all removed. Why: the commit no longer carries the stage's checks, and the last look is the best record left.
- 2026-12-11 · (pm) A decision logs a change only when the first-seen text sits inside a quoted segment of a dated line ("…" or “…”), not just anywhere in it. Lines inside HTML comments or fenced code don't count, and neither do future or impossible dates. A check struck through whole counts as removed. Why: review and verify found that a short check was matched by any unrelated decision, and that a line quoting only the new text passed ([review](2026-12-11-long-run-hardening/evidence/stage-1/review.md)). The denial's own line already quotes the text.
- 2026-12-11 · (pm) First-seen records are kept per Goal (the last few), and going back to a known Goal restores its record instead of reseeding it. Why: toggling a Goal word reseeded from HEAD and laundered a reword committed earlier; a new Goal still starts fresh.
- 2026-12-11 · Stage 1 closed: the check-change gate, verified by a fresh agent after one review fix round ([report](2026-12-11-long-run-hardening/evidence/stage-1/report.md), [review](2026-12-11-long-run-hardening/evidence/stage-1/review.md)).
- 2026-12-11 · (pm) With no committed evidence report yet (a plan's first stage in a fresh repo), the quick check is skipped. Why: no stage has closed on green, so there is no earlier green to compare against.
- 2026-12-11 · (pm) A `Progress:` line is set aside from parsing in plain or markdown form (bullet, bold, italic), stays in the `## Now` text kept for context, and doesn't count as the plan moving for autopilot's stall counter. `jbit:resume` lists only builder worktrees and their branches, and removes or merges nothing without the user's go. Why: stage 2's review found that formatted Progress lines misled the stage parse, and that a broad listing put the user's own branches at risk ([review](2026-12-11-long-run-hardening/evidence/stage-2/review.md)).
- 2026-12-11 · Stage 2 closed: the quick check, the resume listing and the `Progress:` line, verified by a fresh agent after one review fix round, with a headless `jbit:resume` run ([report](2026-12-11-long-run-hardening/evidence/stage-2/report.md), [review](2026-12-11-long-run-hardening/evidence/stage-2/review.md)).
- 2026-12-11 · (pm) Each dialog is logged as one line to `<name>-console.txt` and stdout: `[dialog] <type> "<message>" -> <accepted|dismissed> (<step|default>) at <load|step N|after steps>`. The message is cut at 200 characters with control and format characters removed, and `promptText` is never logged. A step's `dialog` must ride on an action, applies to a `beforeunload` that step opens too, and `promptText` is capped at 1000 characters. Why: one line per dialog keeps the evidence readable, and what a step types into a prompt may be a test secret.
- 2026-12-11 · Install Playwright for capture (`capture.mjs install`, into `~/.cache/jbit/capture`). Why: the user's yes ("Yes go with your recommendation."), so stage 3's browser checks can be proven.
- 2026-12-11 · Stage 3 closed: browser dialogs logged and settled in `capture.mjs`, with a per-step accept or dismiss. A fresh agent verified it in a real browser after one review fix round ([report](2026-12-11-long-run-hardening/evidence/stage-3/report.md), [review](2026-12-11-long-run-hardening/evidence/stage-3/review.md)).
- 2026-12-11 · (pm) A prompt accepted with the step's `promptText` logs `-> accepted with the step's promptText`, never the text itself. Why: the reader learns the step typed something, and nothing leaks.
- 2026-12-11 · (unattended) Release this work as 2.3.0 on all four hosts and push `main` after stage 4 closes. Why: it adds features without changing earlier behaviour, so a minor bump fits, as 2.1.0 and 2.2.0 did. The user armed the run `outward`, and every earlier release here was pushed.
- 2026-12-11 · (pm) The host builds rewrite resume's `.claude/worktrees/` mention, through each host's `capability.json`, as "the worktrees `git worktree list` shows on `worktree-agent-*` branches". The Claude parity mock now answers `git show :<path>` from the index rather than HEAD, and its clock is pinned to 2026-12-11. Why: the build's leak check refuses Claude-specific paths, the gate must read the staged plan, and a 1969 clock made every dated decision count as future.
- 2026-12-11 · Stage 4 closed: 2.3.0 on all four hosts, the gate's parity scenarios on each, a live headless close on Claude Code, and stages 2 and 3 re-run. A fresh agent verified it, and the review found nothing to fix now ([report](2026-12-11-long-run-hardening/evidence/stage-4/report.md), [review](2026-12-11-long-run-hardening/evidence/stage-4/review.md)).
- 2026-12-11 · (pm) The comparison is bounded: 50 checks, 1,000 characters a check, the latest 500 dated decision lines, 4,000 characters a line. Why: the plan text is user input, and the hook runs on every commit.
- 2026-12-11 · Timing tests budget in multiples of a reference workload measured on the same machine: 8 for the hook's readers, 25 for the report renderer. Why: the user's pick, after the fixed 100 ms limit failed on this machine and the report's 500 ms one flaked under load; this replaces the earlier call to leave the Baseline's test as it was.
- 2026-12-11 · Removed the 11 builder worktrees left from earlier sessions and their `worktree-agent-*` branches, and the untracked `docs/research/vanilla-claude-code-2026-11.md`. Why: the user asked; the four branches with commits not in `main` held Dec 6 builds whose files have since landed in `main` through other commits.
- 2026-12-11 · Agents: wide, again. Why: the user's own command ("jbit autopilot wide outward") in this session.

## Open questions
- Stage 3's browser tests need Playwright: the `JBIT_CAPTURE_CACHE` cache, or an install, which waits for your yes (as `jbit:verify` says). Without it, 11 capture checks stay skipped and stage 3's dialog checks can't be proven.
- From stage 1's review ([review](2026-12-11-long-run-hardening/evidence/stage-1/review.md)), deferred:
  - A new session that starts after a commit that reworded checks without closing the stage seeds from HEAD, so it misses that reword. This is the HEAD fallback the plan decided on; closing the gap would mean seeding from the commit that first put the stage in `## Now`.
  - Outside autopilot the post-run gate doesn't run, so `sed -i … PLAN.md && git commit -am` gets past the gate, which reads the plan before `sed` changes it. The open-checks gate already has the same gap.
- From stage 2's review ([review](2026-12-11-long-run-hardening/evidence/stage-2/review.md)), deferred:
  - A plan saved with CRLF line endings loses its Mode line and every check, so the close gate sees no checks. This comes from older regexes, not this plan.
  - `jbit:resume` now runs the quick test command `CLAUDE.md` names before the user says go. A hostile repo with a planted evidence report could use that to run a command. Stage and verify already run the project's tests, but the `JBIT models:` line in `CLAUDE.md` waits for the user's word. Your call.
  - Every worktree merge commit lands after the last report, so the quick check runs again after each merge. It only costs time.
- From stage 3's review ([review](2026-12-11-long-run-hardening/evidence/stage-3/review.md)), deferred: the browser tests never open a dialog during load or after the steps, so `at load` and `after steps` are proven only by a fake-page unit test.
- From stage 4's review ([review](2026-12-11-long-run-hardening/evidence/stage-4/review.md)), deferred: no parity scenario checks that a future-dated decision is ignored (only a unit test does), and none reads the first-seen record kept in session state (the scenarios seed it from the last commit), so a host that lost that state between hook calls would go unnoticed.
- Next to stage 2, not in scope: `jbit:resume` doesn't look for a defect a dead session left planted (from the fail-first plan below). It could join stage 2 if you want it.
- From stage 3 of [HTML evidence report](2026-12-06-html-evidence-report.md) ([review](2026-12-06-html-evidence-report/evidence/stage-3/review.md)), deferred: an Antigravity compound command can plant a symlink in an earlier step (`tar xf`, `unzip`) that the report then writes through, as for capture; the Codex and Antigravity hooks refuse `2>&1`, `| tail` and `cd <proj> &&` around the installed scripts, and Codex calls a read-only chain a write; no hook stops a project's own `scripts/report.mjs`, only the skill text.
- From stage 2 of [HTML evidence report](2026-12-06-html-evidence-report.md) ([review](2026-12-06-html-evidence-report/evidence/stage-2/review.md), [report](2026-12-06-html-evidence-report/evidence/stage-2/report.md)), deferred: nested lists in the pages render flat; a line of 2 million `[` takes about 4 s to render; a plan with two `## Decisions` headings shows the first only, untested; the verifier counted `if (r) set.add(r)` null filters (`report.mjs` stage and plan) as not guards (they neither throw nor return), where stage 2's first round failed a redundant `r &&` as a gap — the guard step has no rule for that shape.
- From stage 1 of [HTML evidence report](2026-12-06-html-evidence-report.md) ([review](2026-12-06-html-evidence-report/evidence/stage-1/review.md)), deferred: a hard link inside a stage folder can show a same-filesystem file inline (`realpath` can't see it); `realpath`, `stat` and `open` run separately, so a raced symlink swap could slip in.
- From stage 1 ([report](2026-12-06-fail-first-trim/evidence/stage-1/report.md), [review](2026-12-06-fail-first-trim/evidence/stage-1/review.md)), deferred:
  - The eval cases' trace-regex graders see only Write and Edit, but the headless runs wrote evidence with Bash; give the fixtures a fixed check slug and grade the files on disk.
  - `guards-recorded` passes on one guard line; the Row passes with no guard lines at all; with no `equivalent` verdict, a redundant guard is a gap no test can kill.
  - `claude plugin eval`'s sandbox mounts the workspace read-only for Bash on this machine, against its docs ([probe](2026-12-06-fail-first-trim/evidence/stage-1/sandbox-probe.txt)); worth reporting through `/feedback`.
  - Verify sits exactly at its 300-word cap.
- From stage 3 ([report](2026-12-06-fail-first/evidence/stage-3/report.md), [review](2026-12-06-fail-first/evidence/stage-3/review.md)), deferred:
  - No grader catches a test edited mid-run and then restored, or a defect never planted (the code-restored graders pass a run that plants nothing); the gap case accepts a red file without checking its exit; trace graders see only Write, not Bash-written evidence.
  - The eval scaffolds write to the current directory without a guard and commit with the runner's git config.
  - `~/.docker/contexts` is now a plain copy; Docker Desktop may restore the link, which blocks Bash-granting evals again (undo: `rm -r ~/.docker/contexts && ln -s /win/c/Users/ungac/.docker/contexts ~/.docker/contexts`).
- From stage 2 ([report](2026-12-06-fail-first/evidence/stage-2/report.md), [review](2026-12-06-fail-first/evidence/stage-2/review.md)), deferred:
  - Red files are read whole, so a huge `red-*.txt` or one linked to `/dev/zero` or a pipe can hang the hook (as `report.md` already can); `$.fs` has no bounded read.
  - Symlinked red files are followed; the gate only answers yes or no, so nothing leaks.
  - A red file tracked at HEAD but deleted from the working tree fails before the commit and passes after it.
  - A red file can pass from the working tree alone, untracked; requiring the commit or HEAD to hold it is your call.
- From stage 1 ([report](2026-12-06-fail-first/evidence/stage-1/report.md), [review](2026-12-06-fail-first/evidence/stage-1/review.md)), deferred:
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

## Standing decisions
- Standing decisions from earlier plans are in [decisions.md](../decisions.md).

## Shipped
- 2026-12-06 · HTML evidence report: `report.mjs` in the verify skill renders each stage's `report.md` to `report.html` and the finished plan to `docs/evidence/index.html`, screenshots linked locally, on all four hosts (2.2.0, pushed) — [plan](2026-12-06-html-evidence-report.md) · [evidence](2026-12-06-html-evidence-report/evidence/)
- 2026-12-06 · Fail-first trim: verify's fail-first step cut to the red run, revert and one guard step (mutation pass and tool section removed); an experiment against JBIT at `8d673e5` found the old verify passing checks with an untested, unnamed guard 10 of 10, which the guard step fails; a new eval case for it (2.2.0, pushed) — [plan](2026-12-06-fail-first-trim.md) · [evidence](2026-12-06-fail-first-trim/evidence/)
- 2026-12-06 · Fail-first: verify plants a defect in risky logic and shows its test failing, then restores the code; a hand-planted mutation pass; the commit hook refuses a stage close without a red file per `fail-first` check, on all four hosts; two eval cases (2.2.0, pushed) — [plan](2026-12-06-fail-first.md) · [evidence](2026-12-06-fail-first/evidence/)
- 2026-11-07 · Verification evidence: verify saves a per-check report and its output to `docs/evidence/stage-<n>/`, stage and autopilot link it, archiving carries it along, and the commit guard refuses to close a stage without it (keel 0.5.0–0.5.2) — [plan](2026-11-07-verification-evidence.md) · [evidence](2026-11-07-verification-evidence/evidence/)
- 2026-11-17 · Fan-out limit: `stage`, `autopilot` and `plan` follow a `CLAUDE.md` limit on agents at once and worktrees; README "Slower machines" (1.1.0, pushed) — [plan](2026-11-17-fan-out-limit.md) · [evidence](2026-11-17-fan-out-limit/evidence/)
- 2026-11-17 · Handoff overflow: role agents hand back 20 lines at most and say what they cut; the reviewer saves `review.md`; the verifier hands back its table for the main session to write `report.md` (1.2.0, pushed) — [plan](2026-11-17-handoff-overflow.md) · [evidence](2026-11-17-handoff-overflow/evidence/)
- 2026-11-17 · Restore 0.18.1 as 2.0.0: 0.18.1's plugin back, unchanged in behaviour, with a "Moving from 1.x" note and 1.2.0's verifier handback (2.0.0, pushed) — [plan](2026-11-17-restore-2-0-0.md) · [evidence](2026-11-17-restore-2-0-0/evidence/)
- 2026-11-20 · Copilot and Codex hosts: `hosts/build.mjs` generates `plugins/jbit-copilot/` and `plugins/jbit-codex/` from the Claude plugin, with the hook ported to a Node command hook, parity scenarios, and each host proven end to end from an isolated install (not yet pushed) — [plan](2026-11-20-copilot-codex-hosts.md) · [evidence](2026-11-20-copilot-codex-hosts/evidence/)
- 2026-11-23 · Screenshot evidence: a capture script in the verify skill (project Playwright, then a pinned cache install after the user's yes), before and after shots described by the verifier, the commit gate refusing a missing linked image, and the same-line evidence rule, on Claude Code, Copilot CLI and Codex CLI — [plan](2026-11-23-screenshot-evidence.md) · [evidence](2026-11-23-screenshot-evidence/evidence/)
- 2026-11-25 · Antigravity host: `hosts/build.mjs` generates `plugins/jbit-antigravity/`, a native `agy` plugin with the hook on the shared core, home guard, parity scenarios, and a headless UI stage closed live from an install by path (not yet pushed) — [plan](2026-11-25-antigravity-host.md) · [evidence](2026-11-25-antigravity-host/evidence/)
- 2026-12-03 · Monorepo Playwright lookup: the capture script finds a workspace's own Playwright, bounded by the git top level; it names rejected links in miss messages; and it imports only `playwright-core` under a resolve guard (2.1.0, pushed) — [plan](2026-12-03-monorepo-playwright.md) · [evidence](2026-12-03-monorepo-playwright/evidence/)
