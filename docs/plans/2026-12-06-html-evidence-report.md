# JBIT plan

## Goal
Give every verified stage a presented HTML page of its evidence, and the finished plan one page that pulls the stages together. A small script in the verify skill, Node built-ins only, renders a stage's `report.md` to `report.html` beside it: the check table with each result, the linked proof (text files shown inline, folded), and the screenshots inline, before and after side by side. When the last stage is verified, it also writes `docs/evidence/index.html`: the plan's Goal, each stage with its checks and results, links to the stage pages, the decisions and what's left open. Screenshots stay local: the pages link them by relative path, never embed or upload them, and show a plain placeholder for one that isn't on this machine. Nothing is shared or published. Done means the script works from the Claude Code plugin and from the Copilot, Codex and Antigravity packages, verify runs it, and the suite, docs check, host tests, parity and validate stay green.
Evidence: [2026-12-06-html-evidence-report/evidence/](2026-12-06-html-evidence-report/evidence/)

## Baseline
2026-12-06 · at `c60696a`: tests: 623 pass, 0 fail (`claude plugin test plugins/jbit`) · docs checks: 63 pass (`node --test plugins/jbit/tests/docs.check.mjs`) · capture checks: 49 pass, 11 skipped, no browser cache set (`node --test plugins/jbit/tests/capture.check.mjs`) · host tests: 178 pass (`node --test hosts/build.test.mjs hosts/copilot/hook.test.mjs hosts/codex/hook.test.mjs hosts/antigravity/hook.test.mjs`) · parity: 47 pass (`node --test hosts/parity/codex.test.mjs hosts/parity/copilot.test.mjs hosts/parity/antigravity.test.mjs`) · validate: passes (`claude plugin validate .`) — from the [trim plan's stage 3 evidence](plans/2026-12-06-fail-first-trim/evidence/stage-3/report.md), same tree

## Now
All stages done. Stage 3 · All four hosts closed 2026-12-06: the hooks allow the installed `report.mjs`, a live verify from Copilot, Codex and Antigravity wrote the stage page, and a headless Claude Code close committed a current plan page ([evidence](2026-12-06-html-evidence-report/evidence/stage-3/report.md)). Plan page: [evidence/index.html](2026-12-06-html-evidence-report/evidence/index.html).
Agents: wide — confirmed 2026-12-06 18:20

## Stages
- [x] 1. Stage page — `report.mjs stage` renders `report.md` to a self-contained, escaped `report.html` with proof and screenshots inline; tests
- [x] 2. Plan page and verify — `report.mjs plan` writes `docs/evidence/index.html` at the last stage; verify runs the script after each report; README, field guide, docs checks; the host packages carry the script
- [x] 3. All four hosts — the script runs from each host's installed package; a live verify under Claude Code writes both pages

## Decisions
- 2026-12-06 · A small script in the verify skill renders the pages, not the model. Why: the user's pick; a script is repeatable, cheap and keeps one look, where model-written HTML costs tokens and drifts.
- 2026-12-06 · Screenshots stay local: the pages link them relatively and never embed or upload them. Why: the user's pick; the evidence `.gitignore` already keeps images out of git.
- 2026-12-06 · One page per stage, plus a final plan page once all stages are complete. Why: the user's pick.
- 2026-12-06 · The script works on all four hosts; no sharing or publishing. Why: the user's pick.
- 2026-12-06 · (pm) The script is `plugins/jbit/skills/verify/scripts/report.mjs`, Node built-ins only, beside `capture.mjs`, run as `node "${CLAUDE_SKILL_DIR}/scripts/report.mjs"`; `hosts/build.mjs` already copies the skill's `scripts/` and rewrites that path for each host. Why: the same route the capture script proved on every host.
- 2026-12-06 · (pm) It renders the Markdown that verify's report format uses (headings, the table, links, code spans, emphasis, lists, paragraphs) and shows anything else as escaped text; no Markdown library. Why: the format is fixed by the verify skill, and a dependency would need installing on every host.
- 2026-12-06 · (pm) `report.html` and `index.html` are committed beside `report.md`, as text; the images they show stay git-ignored. Why: the page then travels with the archived plan, and opens anywhere the screenshots are.
- 2026-12-06 · (pm) The plan page is written when verify verifies the plan's last stage, from `docs/PLAN.md` and each `stage-<n>/report.md`. Why: that's the moment every stage report exists, and archiving moves `docs/evidence/` with the page in it.
- 2026-12-06 · (pm) The commit gate is unchanged: it still reads `report.md` only. Why: the page is a view of the report, not new evidence.
- 2026-12-06 · (pm) Stage 1's escaping check is `fail-first`: turning report text into HTML is parsing that can be quietly wrong.
- 2026-12-06 · (pm) Scale: three stages, one plan; no charter. No research: nothing outside the repo changes this plan.
- 2026-12-06 · Agents: wide, carried; the user named it in this session ("JBIT autopilot wide").
- 2026-12-06 · (pm) The pages link only text proofs (`.txt`, `.log`, `.json`, `.md`, `.diff`, `.patch`) and raster images (`.png`, `.jpg`, `.jpeg`, `.gif`, `.webp`); any other file in the folder shows as text. Why: stage 1's security review found a linked `.html` or `.svg` opens script from `file://`, outside the page's CSP.
- 2026-12-06 · (unattended) Verify's 300-word docs check narrows to its fail-first section, and verify as a whole gets a new cap of 120 words over stage 1's commit. Why: the 300 words were a budget for fail-first, which sits at it; running the report script is new work, and a separate, smaller cap keeps the skill from creeping without cutting fail-first text the last plan settled.
- 2026-12-06 · (pm) `report.mjs plan [plan-file] [evidence-dir]` defaults to `docs/PLAN.md` and `docs/evidence/`. Why: the sample render (and a later re-render of an archived plan) needs another plan and folder; verify uses the defaults.
- 2026-12-06 · (unattended) Shipping `report.mjs` in the Copilot, Codex and Antigravity packages moves from stage 3 into stage 2; stage 3 keeps running it from each host and the live verify. Why: once verify names the script, `hosts/build.mjs` refuses to build a host that lacks it, and stage 2's check needs host tests green; splitting them would leave the packages unbuildable between commits.
- 2026-12-06 · (pm) `report.mjs plan` renders each stage page that has a report before the plan page. Why: a live run showed stages verified before the script existed got no page, and the plan page is meant to pull every stage together.
- 2026-12-06 · Released as 2.2.0 and pushed to `origin/main` (the marketplaces read the repo): the user's choice of version and their "push and publish". The plugin, the three host packages and their marketplace files, and the field guide say 2.2.0. `plugins/jbit/evals-ablation/`, swept into stage 2's commit by mistake, was dropped from the unpushed commits first, at the user's pick; it stays untracked.
- 2026-12-06 · Agents: wide, restamped; the user named it again in their autopilot command ("jbit Autopilot Wide").

## Open questions
- From stage 3 of this plan ([review](2026-12-06-html-evidence-report/evidence/stage-3/review.md)), deferred: an Antigravity compound command can plant a symlink in an earlier step (`tar xf`, `unzip`) that the report then writes through, as for capture; the Codex and Antigravity hooks refuse `2>&1`, `| tail` and `cd <proj> &&` around the installed scripts, and Codex calls a read-only chain a write; no hook stops a project's own `scripts/report.mjs`, only the skill text.
- From stage 2 of this plan ([review](2026-12-06-html-evidence-report/evidence/stage-2/review.md), [report](2026-12-06-html-evidence-report/evidence/stage-2/report.md)), deferred: nested lists in the pages render flat; a line of 2 million `[` takes about 4 s to render; a plan with two `## Decisions` headings shows the first only, untested; the verifier counted `if (r) set.add(r)` null filters (`report.mjs` stage and plan) as not guards (they neither throw nor return), where stage 2's first round failed a redundant `r &&` as a gap — the guard step has no rule for that shape.
- From stage 1 of this plan ([review](2026-12-06-html-evidence-report/evidence/stage-1/review.md)), deferred: a hard link inside a stage folder can show a same-filesystem file inline (`realpath` can't see it); `realpath`, `stat` and `open` run separately, so a raced symlink swap could slip in.
- Verify's docs check caps it at 300 words over `8d673e5`, a budget set for fail-first; running the report script adds words. Stage 2 either finds offsetting cuts or narrows the check to the fail-first section, logged as a decision.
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
