# JBIT plan

## Goal
Make a fix's UI evidence show the change, not just the result. `jbit:fix` captures a UI change before and after, compares the two and shows both, as stages already do. Video evidence was planned and then dropped (see Decisions). Done means a live `jbit:fix` run on a sample app shows the before and after of a display bug, all four hosts carry it (2.4.0), and the suites stay green against the Baseline.

## Baseline
2026-12-17 · at `f9e0eb7`:
- tests: 656 pass, 0 fail (`claude plugin test plugins/jbit`)
- docs checks: 76 pass (`node --test plugins/jbit/tests/docs.check.mjs`)
- capture checks: 71 pass, 0 skipped (`node --test plugins/jbit/tests/capture.check.mjs`, cache at `~/.cache/jbit/capture`)
- report checks: 43 pass (`node --test plugins/jbit/tests/report.check.mjs`)
- host tests: 182 pass (`node --test hosts/build.test.mjs hosts/copilot/hook.test.mjs hosts/codex/hook.test.mjs hosts/antigravity/hook.test.mjs`)
- parity: 51 pass (`node --test hosts/parity/codex.test.mjs hosts/parity/copilot.test.mjs hosts/parity/antigravity.test.mjs`)
- validate: passes (`claude plugin validate .`)

## Now
Stage 2 of 2 · Live and 2.4.0
Risk: UI only
Checks:
- [x] A headless `jbit:fix` run on a sample web app fixing a display bug leaves before and after shots and a compare in its scratchpad folder, and its reply names both (proof: run the product; the transcript and shots are saved)
- [x] `hosts/build.mjs` regenerates all hosts; host tests, parity, the plugin suite and validate pass; `plugin.json` says 2.4.0 (proof: command)
Open: none
Mode: autopilot — unattended
Agents: wide — confirmed 2026-12-17 11:44

## Stages
- [x] 1. Fix before and after — `jbit:fix` takes before and after screenshots of a UI change, compares them and shows both
- [x] 2. Live and 2.4.0 — a live fix on a sample app, hosts rebuilt, parity green, version 2.4.0

## Decisions
- 2026-12-17 · Drop video support; keep before and after for `jbit:fix`. All video work (stages 1 and 2, the recording parts of stage 3) is put back to the plan's start (`a197394`) in one commit, the old evidence and worktrees removed, and the plan cut to two stages. Why: the user's pick ("how about is we change plans to not support video? and keep the rest?", then "yes"), after stage 2's hook check failed a third fix round on pre-existing link-parsing guards and stage 1 needed three security rounds.
- 2026-12-17 · Stage 1 check changed: "`record <url> --steps <file> --name drawer --widths 390 --themes light` on a fixture page whose drawer slides in writes `drawer-390-light.webm` (non-empty, plays with a duration over 0) and `drawer-console.txt` (proof: test)" → "`jbit:fix`: for a change that shows in the product, before editing it captures the screen as it is into `<scratchpad>/fix-<slug>/before/`, after the change into `…/after/` under the same names, runs `compare`, Reads both sets and puts both paths in the reply (proof: test, docs check)" — video support dropped by the user ("how about is we change plans to not support video? and keep the rest?", then "yes"); stage 1 became fix before and after
- 2026-12-17 · Stage 1 check changed: "It writes a still per `--frames` time to `frames/drawer-390-light-<ms>ms.png` with animations running: a frame taken mid-transition differs from both the first and the last (proof: test)" → "Every skill stays within its word cap, and no skill mentions recording video (proof: test)" — video support dropped by the user ("how about is we change plans to not support video? and keep the rest?", then "yes"); stage 1 became fix before and after
- 2026-12-17 · Stage 1 check changed: "A console or page error exits 1 and is named in the console file, as for `shot` (proof: test)" → "The host copies carry the new fix text with the script path rewritten (proof: test, host build check)" — video support dropped by the user ("how about is we change plans to not support video? and keep the rest?", then "yes"); stage 1 became fix before and after
- 2026-12-17 · Stage 1 check changed: "With a Playwright that has no ffmpeg, `record` exits with a message naming ffmpeg and the command that installs it, and leaves no partial files (proof: test)" → removed — video support dropped by the user ("how about is we change plans to not support video? and keep the rest?", then "yes"); stage 1 became fix before and after
- 2026-12-17 · Stage 1 check changed: "A `--name` holding `/`, `\` or `..`, or an `--out` outside the project or scratchpad, is refused before the browser starts, as for `shot` (proof: test, fail-first)" → removed — video support dropped by the user ("how about is we change plans to not support video? and keep the rest?", then "yes"); stage 1 became fix before and after
- 2026-12-17 · Stage 1 check changed: "`shot`, `compare`, `install` and `where` behave as before: the 71 existing capture checks still pass (proof: test)" → removed — video support dropped by the user ("how about is we change plans to not support video? and keep the rest?", then "yes"); stage 1 became fix before and after
- 2026-12-17 · Stage 1 closed: `jbit:fix` takes before and after screenshots, compares them and names both folders, verified by a fresh agent with a hand run of the steps ([report](evidence/stage-1/report.md)). Risk line held: UI only (skill text, docs test, host copies), so no review.
- 2026-12-17 · Stage 2 closed: live headless `jbit:fix` run on a sample app and 2.4.0 on all four hosts, verified by a fresh agent with an independent re-shot and the stage 1 re-run ([report](evidence/stage-2/report.md)). Risk line held: UI only (version strings, regenerated host copies), so no review. Not pushed: pushing is outward and this run wasn't armed for it.
- 2026-12-17 · (pm) Scale: two stages, one plan. Version 2.4.0, a minor bump: `jbit:fix` gains a feature (standing decision 2026-11-10).
- ~~2026-12-17 · Plan both asks together: before and after for `jbit:fix`, and video evidence for any UI check that needs motion. Why: the user's words ("Yes please proceed with that and also plan it").~~ — video dropped 2026-12-17
- 2026-12-17 · Agents: wide. Why: the user asked to optimise for parallel work to finish quickly ("optimizing for parallel work so that we can complete this quickly").
- ~~2026-12-17 · (pm) Stages 1, 2 and 3 are built at the same time, each by its own builder in its own worktree, against the interface fixed below; each is then verified by a fresh agent and committed in order 1, 2, 3. Stage 4 runs after them. Why: the user asked for parallel work, and the three touch separate files (`capture.mjs` and its tests; `report.mjs`, the hook and their tests; the skills and docs checks).~~ — dropped 2026-12-17 with video support
- ~~2026-12-17 · (pm) The recording interface, fixed now so the three stages can build at once: `capture.mjs record <url> --name <n> --out <dir> --steps <file> [--widths …] [--themes …] [--frames <ms,…>] [--hold <ms>] [--mask …]`. It writes `<out>/<n>-<width>-<theme>.webm`, stills at `<out>/frames/<n>-<width>-<theme>-<ms>ms.png` (times from the first step, approximate), and `<out>/<n>-console.txt`; animations stay on; recording stops `--hold` ms after the last step and never runs past 30 s. Exit codes match `shot`. Why: the skills and the report need the names before the script exists.~~ — dropped 2026-12-17 with video support
- ~~2026-12-17 · (pm) Stills live in `frames/`, not the stage folder's top level. Why: `compare` and the last stage's re-run read the top-level PNGs, and stills of motion differ run to run by timing, which would read as regressions.~~ — dropped 2026-12-17 with video support
- ~~2026-12-17 · (pm) The verifier proves a motion check from the stills it reads, not by watching the video. Why: an agent can read images, not play video; the video is for the person reviewing.~~ — dropped 2026-12-17 with video support
- 2026-12-17 · (pm) `jbit:fix` keeps its before and after captures in the scratchpad and shows both in its reply; it still gets no evidence folder. Why: the standing quick-fix decisions keep a fix's record to its commit and plan line; a committed fix folder is a change you'd pick (see open questions).
- ~~2026-12-17 · (pm) Videos stay local like screenshots: `*.webm` and `*.mp4` are already in the evidence `.gitignore`, and the pages link them, never embed them. Why: standing decisions 2026-11-06 and 2026-12-06.~~ — dropped 2026-12-17 with video support
- ~~2026-12-17 · (pm) No research: the JBIT cache's `install --only-shell chromium` already put `ffmpeg-1013` beside the headless shell (seen in `~/.cache/jbit/capture/browsers`), and Playwright's `recordVideo` is its documented API; stage 1 tests the one unknown, a project Playwright without ffmpeg.~~ — dropped 2026-12-17 with video support
- ~~2026-12-17 · (pm) Builders don't run `hosts/build.mjs`; the main session regenerates the host copies after each merge, before that stage's verify. Why: three worktrees regenerating the same files would conflict on every merge.~~ — dropped 2026-12-17 with video support
- ~~2026-12-17 · (pm) Scale: four stages, one plan; no charter. Version 2.4.0, a minor bump for a new feature (standing decision 2026-11-10).~~ — dropped 2026-12-17 with video support
- ~~2026-12-17 · Record video only when the motion is what's checked: a check gets a recording only when pass or fail can't be judged from a still of the start or end state (an open or closed state gets a screenshot); recordings default to one width and one theme unless the check says the motion differs across them, `before/` and `rerun-<k>/` included; `jbit:fix` records only when the bug is in the motion itself. Added to stage 3, which is verified but not yet committed. Why: the user passed on a separate review's recommendations ("Please weigh these as plan decisions"); the old wording pulled in modals, dropdowns and toasts, and a 2×2 check could mean up to 12 videos.~~ — dropped 2026-12-17 with video support
- ~~2026-12-17 · (unattended) Stages 1–3 are verified and reviewed in parallel, then committed in order once all pass; review fixes go back to each stage's own builder. Why: same as the parallel build decision; the three touch separate files.~~ — dropped 2026-12-17 with video support
- 2026-12-17 · Autopilot, unattended, Agents wide. Why: the user's own command ("jbit autopilot wide").
- 2026-12-17 · (unattended) A fix's before and after captures stay in the scratchpad and the reply, with no repo folder, settling the open question. Why: it keeps the standing quick-fix rule (a fix's record is its commit and plan line) and adds no new gate; a kept folder can come later if wanted.
- 2026-12-17 · (pm) Archived the Field guide on Pages plan, whose goal was met; its two binding decisions went to [decisions.md](decisions.md). Why: this work goes beyond that plan's Goal.

## Open questions
- From stage 1's review ([review](plans/2026-12-13-field-guide-pages/evidence/stage-1/review.md)), deferred, for the user:
  - The guide loads Google Fonts, so each visitor's IP and User-Agent go to Google; self-hosting the fonts would end it.
  - `main` has no branch protection and the `github-pages` environment no required reviewers, so anyone who can push to `main` changes the public site.
- From stage 1's review ([review](plans/2026-12-11-long-run-hardening/evidence/stage-1/review.md)), deferred:
  - A new session that starts after a commit that reworded checks without closing the stage seeds from HEAD, so it misses that reword. This is the HEAD fallback the plan decided on; closing the gap would mean seeding from the commit that first put the stage in `## Now`.
  - Outside autopilot the post-run gate doesn't run, so `sed -i … PLAN.md && git commit -am` gets past the gate, which reads the plan before `sed` changes it. The open-checks gate already has the same gap.
- From stage 2's review ([review](plans/2026-12-11-long-run-hardening/evidence/stage-2/review.md)), deferred:
  - A plan saved with CRLF line endings loses its Mode line and every check, so the close gate sees no checks. This comes from older regexes, not this plan.
  - `jbit:resume` now runs the quick test command `CLAUDE.md` names before the user says go. A hostile repo with a planted evidence report could use that to run a command. Stage and verify already run the project's tests, but the `JBIT models:` line in `CLAUDE.md` waits for the user's word. Your call.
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
