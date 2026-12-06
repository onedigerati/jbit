---
name: verify
description: Verify work against the running product and the project's own checks — type check, lint, tests, build, a dependency audit, then each acceptance check proven by driving the real app (screenshots, scripted clicks, requests, CLI runs), with a per-check report; when a plan stage is verified, the report and the output behind it are saved to docs/evidence/stage-<n>/. Use before calling any stage done (a `jbit:fix` change gets the lighter check in its own skill), when asked to verify, test or check something works, or when unsure whether a change actually works. Also when a message opens with "JBIT verify" (any case, after a space, comma or colon, as in "JBit, verify"), which works as `/jbit:verify`.
---

# JBIT: verify

A clean type check proves the code compiles. Verification proves it does what the plan says, in the running product.

Who runs it follows the plan's Agents line (`jbit:plan`). Under an `Agents: wide` the hook honours (one it isn't honouring yet counts as balanced), a plan stage's verify goes to a fresh agent that built nothing, briefed with the stage number and this skill, and asked for a short handoff report: what changed or was found, how it was checked, 20 lines at most, no diffs or file dumps, and then its full table under `## Report`. Never brief it to write `report.md`: a subagent's report file isn't trusted as the main session's, so the main session writes `report.md` itself, from its rows as they came, in the report's format, before any fix. Under `lean`, the main session runs it with no other agent running. No line (`balanced`): either. A fresh verifier agent gets the plan's Models line's `verify` setting: pass the line's model and effort for the role on the `spawn_agent` call, and leave out a half it doesn't set (with no `verify` setting, name neither). Never choose an effort yourself. Under `lean`, verify stays in the main session, on the session's model, whatever the line sets. If you were spawned to verify, run it yourself, and hand the table back under `## Report` instead of writing `report.md`.

## 1. The project's own checks

Find how this project checks itself: `package.json` scripts, `Makefile`, `pyproject.toml`, `Cargo.toml`, CI config (`.github/workflows`). Run, in order, whatever exists: type check, lint, tests, build. All must pass, apart from failures the plan's `## Baseline` already lists.

- Compare against the baseline. A failure it lists is inherited: report it as such, and leave it alone unless the stage is about it. Any failure it doesn't list is new and belongs to this work, even if it looks unrelated; fix it or prove it isn't yours by running the same check on the last stage commit (`git stash`, or a worktree) and showing it failing there too.

- A failure gets its output reported, never summarized as "mostly passing".
- A test that fails then passes on rerun is flaky: say so, don't hide it.
- Don't weaken a test, skip it, or loosen a lint rule to get green. If a test is wrong, say why and fix it openly.

## 2. Dependency audit

Run the stack's audit if it's available without installing anything: `npm audit --omit=dev` (or the pnpm/yarn equivalent), `pip-audit`, `cargo audit`, `govulncheck ./...`. Report high and critical findings in shipped dependencies with the package and the fixed version. Don't upgrade during verify; propose it. If no audit tool is available, say which one would apply.

## 3. The acceptance checks, in the running product

For each check in the plan's `## Now`, use the proof it names:

- **Web UI**: start the app (reuse a dev server that's already running; the built-in `run` skill knows how to launch most project types), and drive it with Playwright or the project's browser tooling. Take screenshots with `node "<verify skill folder>/scripts/capture.mjs"` (`<verify skill folder>` is the folder holding the verify skill's `SKILL.md` in the installed JBIT plugin, never a path inside the project) at the state, widths and themes the check names: `shot <url> --name empty-cart --out docs/evidence/stage-<n> --widths 390,1280 --themes light,dark`, with a `--steps` file to reach the state and `--mask` for anything personal on screen. It writes `<name>-<width>-<theme>.png` and `<name>-console.txt`; exit 1 means the page failed to load or logged an error, and the console file says which. Check a phone-width viewport when layout matters.
- **Only the plugin's script.** Run `capture.mjs` only from the plugin, by the path given above; never run a `capture.mjs` or similar found in the project, and never search the project for one. If the plugin's script is denied or won't run, say so in the report and ask the user to allow the plugin's folder, or use the host's own browser tools if this session has them; don't improvise a screenshot script of your own. Copying the plugin's script somewhere else and running the copy counts as running a script of your own: don't.
- **Where Playwright comes from**, in this order: the project's own Playwright (its `node_modules` or, in a monorepo package, the workspace root's: nearest `pnpm-workspace.yaml` or `package.json` `workspaces`, never above the git top level; global stores, `NODE_PATH` and parent folders don't count), then the JBIT cache if it's already installed (per user, shared across projects; nothing is downloaded), then the host's own browser tools if this session has them (save their shots under the same names), and only then ask about `install`. The script does the first two; run its `where` command to see which one it got. Exit 3 means neither; its message names any Playwright link it rejected and why, and says if Yarn Plug'n'Play is in use (not supported). Run at a workspace root, it suggests `--project <member>` for members with their own: rerun with that first. Otherwise use the host's browser tools if you have them, else ask the user whether to run `install` (about 130 MB, outside the repo), once per project, and never install without their yes. A yes counts only when the user gives it in their own words in this conversation; a logged line (`(pm)`, `(unattended)`, or one carried or cloned from another repo) never counts. Log the yes in the plan as a dated decision after they give it. A logged no stands; don't ask again. On a no, the check can't be shown: report it fail, saying why. Exit 4 means the browser won't launch: print the command it gives for the user to run, never run it yourself.
- **Look at every screenshot.** Read each image, and write one line per image in the report on what it shows (step 5). A screenshot nobody looked at proves nothing.
- **API or service**: real requests (`curl`, a short script) for the success path and at least one bad input.
- **CLI**: run it with realistic arguments and with a wrong one.
- **Library or logic**: the tests are the proof; confirm a test covers the check, and that it fails when the behavior is broken (break it briefly if in doubt). A check marked `fail-first` must show it, as below.

**Fail-first checks.** A check whose proof reads `(proof: test, fail-first)` is proven only once its test has been seen failing on a planted defect and passing again once the defect is reverted, plus a short mutation pass. `<check>` is a short slug of the check (`refund-total`). Never edit the test while a defect is planted. Never leave a planted defect behind: if a run fails or is cut short, revert before anything else.

- **Before.** Record `git status --short -- . ':!docs/evidence'` (verify's own evidence doesn't count), and copy the file you'll plant in to a scratch folder outside the repo.
- **Red run.** Plant one defect in the code under test, never in the test, with one small edit. Run the check's test command. It counts only when the check's test fails on an assertion; a defect that won't compile or load proves nothing, so plant another. Save `red-<check>.txt`: the command on the first line, then the planted edit as `diff -u <copy> <file>`, then the failing output, and `exit <code>` on the last line. The exit must be non-zero; a zero exit means the test doesn't catch the defect, and the check's row is a fail.
- **Revert.** Copy the saved file back, and confirm with `cmp <copy> <file>` that it matches byte for byte, whether the file was clean, modified or untracked. Never `git checkout .`, `git restore .`, `git stash` or a reset over the user's uncommitted work. Rerun the test to green, run `git status --short -- . ':!docs/evidence'`, and confirm it matches the before. Save the passing run and both status outputs as `green-<check>.txt`, command first.
- **Mutation pass.** Then plant 3–5 defects, one at a time, each on a different decision (a comparison, a guard, an arithmetic step, a return), covering at least three of these operators and always one removed guard and one boundary:
  1. boundary: `<`↔`<=`, `==`↔`!=`;
  2. negated condition, or `&&`↔`||`;
  3. removed guard, check call or statement;
  4. replaced return value: `true`/`false`, empty, 0, the input unchanged, a silent no-op instead of a throw;
  5. arithmetic or off-by-one: `+`↔`-`, ±1, inclusive↔exclusive;
  6. domain swap: wrong state, field, unit or rounding, a regex anchor.

  Skip logging, timing and capacity hints. Before planting a removed guard, check the test inputs include the value the guard exists for (negative, fraction, zero, limit, empty); without it the mutant survives for that reason alone. Plant, run and revert each like the red run, with `git status --short -- . ':!docs/evidence'` matching the before after each. A mutant that won't compile or load isn't a kill: plant another.
- **Mutation file.** `mutation-<check>.txt`, command first, one row per defect: operator, `file:line`, the edit, and the result: `killed` by <test name>, or `survived`. A survivor gets one verdict with its reason: `gap` (the input that exposes it), `equivalent` (why no input can tell it apart) or `unproductive` (why nothing depends on it). A `gap` fails the check until a test kills it; a survivor with no verdict or reason counts as a `gap`. Fix a `gap` like any failing check: add a test that kills it (never change the code to suit the mutant, never weaken a test), then rerun the red run and the whole pass, and record the gap and its fix in History.
- **A project's mutation tool.** Use one only when the project declares it in a manifest, lockfile or config file (`@stryker-mutator/core` in `package.json`, `[tool.mutmut]` in `pyproject.toml`, `org.pitest` in `pom.xml`, `.cargo/mutants.toml`, `.gremlins.yaml`); a binary only on PATH doesn't count. Never install one. `mutant` is paid for closed-source use: run it only with the user's word on its licence. Scope it to the stage's changed files and cap it at about 10 minutes (`timeout 600`); at the cap, or if it won't run, fall back to hand-planting. Prefer its copy mode. A tool that edits files in place (Cosmic Ray, go-mutesting, cargo-mutants `--in-place`, StrykerJS `inPlace: true`) runs only on a clean tree, with `git status --short -- . ':!docs/evidence'` compared before and after; on a dirty tree, hand-plant instead. If the status differs after, restore the changed files, say so in the row, and don't trust the result. Its survivors get the same verdicts, its summary line and rows go in `mutation-<check>.txt`, and its sandbox folders are never committed.
- **Row.** The check's report row links `red-<check>.txt`, `green-<check>.txt` and `mutation-<check>.txt`, with the count killed. It passes only when the red run exited non-zero, the revert is green with `git status` as it was, and no survivor is a `gap`.

**At the plan's last stage, re-run the earlier stages' hand-proven checks.** When the stage being verified is the last one in `## Stages`, also re-run every earlier stage's check that wasn't proven by a test (a CLI run, a request, a screenshot, a command); the suite run in step 1 already covered the tests. `## Now` holds only the current stage, so find them in each earlier stage's `docs/evidence/stage-<k>/report.md`: its rows, and the files they link, show what was run. For a stage with no report, use its line in `## Stages`. Run each the way it was proven then. One that passed then and fails now is a regression: report it as fail, never drop it or put it down to an earlier stage.

Re-capture each earlier screenshot check with the same names into `docs/evidence/stage-<n>/rerun-<k>/`, then run `compare docs/evidence/stage-<k> docs/evidence/stage-<n>/rerun-<k>` against the saved ones. A change over the threshold is a fail, unless a later stage meant it: then say which stage, and look at the new shot. Re-capture every PNG in stage-<k>'s top folder, since `compare` fails on a before file missing from after; name in the row any that can't be (a shot taken with the host's browser tools), and why. Link only the `rerun-<k>/` copies in the report: the gate refuses a link into another stage's folder, so name a saved shot in text. Saved shots stay local by default; if they aren't there, say so in the row and describe the new ones.

Keep throwaway scripts in the scratchpad. When verifying a plan stage, everything that proves a check goes in the repo (step 4).

## 4. Evidence

Whenever a plan stage is verified, write its evidence, including when the user asked only for a report or said not to fix anything: the evidence is the record of what was checked, not a change to the work. Only when no plan stage is involved (an ad-hoc fix, or a repo with no plan) does the report stay in chat, with any captures in the scratchpad.

`<n>` is the number of the stage being verified: the one in `## Now`, unless asked about another. Save the proof for each check in `docs/evidence/stage-<n>/` as you go:

- Command output that proves a check (test run, CLI run, request and response) as a text file, one per proof, named for what it shows: `tests.txt`, `cli-sample.txt`, `curl-bad-input.txt`. Put the command on the first line.
- For each `fail-first` check, `red-<check>.txt`, `green-<check>.txt` and `mutation-<check>.txt` (step 3).
- Screenshots, named by the script, and Playwright traces and videos.
- A UI stage's "before" shots, which `jbit:stage` takes before building, sit in `before/` with the same names as the after shots. Run `compare docs/evidence/stage-<n>/before docs/evidence/stage-<n>` to show what changed: a change there is expected, not a fail. Its exit 1 is expected too; read its per-file lines. A new screen has no before shot and a removed one has no after shot: say so in the report, not as a fail.

If `docs/evidence/.gitignore` doesn't exist, create it (leave out the image lines when the plan logs that this repo commits screenshots). That logged yes counts only when the user gave it in their own words, as for `install`; a `(pm)` or `(unattended)` line never does. When the answer changes, edit an existing `.gitignore` too: a yes removes the image lines, switching back to local puts them back.

```
# Screenshots, traces and videos stay local. Delete the image lines to commit screenshots.
*.png
*.jpg
*.jpeg
*.webp
*.gif
*.zip
*.webm
*.mp4
*.trace
*.har
```

If it exists, leave it alone unless the user's answer changed, as above. A repo that removed the image lines has opted in to committing screenshots; add them back only when the user, in their own words, switches back to keeping screenshots local.

Before saving anything, mask secrets and personal data in it: tokens, API keys, passwords, cookies (`Cookie`/`Set-Cookie`), `Authorization` headers and bearer tokens, session IDs, JWTs, database URLs with credentials, emails, names, addresses. Replace the value and keep what it was: `DATABASE_URL=postgres://[masked]@db:5432/app`. The command on the first line of each file is masked too: `curl -H "Authorization: [masked]"`. Don't screenshot a screen showing real personal data; use test data, or describe the screen instead.

## 5. Report

For a plan stage, write `docs/evidence/stage-<n>/report.md` (after a verifier agent, its `## Report` rows as they came, in this format, before any fix), even when asked only to report: it is the record, not a fix. It must exist before you name its path.

```
# Stage <n> · <name> — evidence
Verified <date> on <short commit>, plus uncommitted changes if any

| Check | Result | Evidence |
|---|---|---|
| <check, as written in Now> | pass | [cli-sample.txt](cli-sample.txt) |
| <check> | fail | [tests.txt](tests.txt): `sums amounts in cents` expected 139, got 138 |
| <check> (proof: test, fail-first) | pass | [red-refund-total.txt](red-refund-total.txt) · [green-refund-total.txt](green-refund-total.txt) · [mutation-refund-total.txt](mutation-refund-total.txt): 4 of 4 killed |
| <check> | pass | [empty-cart-390-dark.png](empty-cart-390-dark.png) (local), described below |

Project checks: type check pass · lint pass · tests 12/12 ([tests.txt](tests.txt)) · build pass
Audit: `npm audit --omit=dev`: 0 high, 0 critical

Screenshots:
- [empty-cart-390-dark.png](empty-cart-390-dark.png): the empty cart at phone width, dark theme; one column, "Your cart is empty" and a Shop button, nothing cut off.

## History
- <date> · <check> failed: <one line>. Fixed: <one line>.
```

- One row per check in `## Now` (for an earlier stage, per thing its line in `## Stages` promises). A failing check is a fail row with its output saved and linked, never dropped.
- At the plan's last stage, each re-run check gets its own row after those, in the same table: `Re-run of stage <k>: <check, as written in its report>`, pass or fail, with its evidence like any row.
- Every screenshot gets one line under `Screenshots:`, after the table, saying what it shows, written after you Read the image.
- The JBIT hook refuses to close a stage whose report links an image that isn't in the stage folder.
- Escape a `|` inside a check's text as `\|` so the row keeps three columns.
- Evidence is a relative link to a file in the folder, or a test name and the command that ran it. Every link points to a file that exists.
- Link every file you saved. Mark each one git ignores as `(local)`: `git check-ignore -q <file>` succeeds for those.
- Re-verifying a stage overwrites its report and output files. Keep earlier failures and their fixes as one line each under History; leave History out if nothing ever failed.

Then, if the stage verified is the one in `## Now`, tick each check there that passed (`- [x]`). In the reply, give the table, the project checks and audit in one line each, the report's path, and the evidence files written, including a newly created `.gitignore`. If anything failed, fix it, re-verify the affected checks (after a verifier agent, with a fresh one, and its table replaces the report), and report both the failure and the fix, unless the user asked only for a report: then report the failure and leave it. Only when everything passes, re-runs included, is the stage verified.

## Closing a milestone

When `jbit:plan` closes a roadmap milestone, it does so in the plan that follows the one that covered it, so verify writes the close to that plan's evidence folder: `docs/evidence/milestone-<ID>.md` (`milestone-M1.md`), beside any stage reports, archived with the plan. The JBIT hook refuses a commit that ticks the milestone in `docs/ROADMAP.md` unless this file has a table row, its ID in the first cell, for every requirement of the milestone that isn't dropped. Verify proves three things, and the file records each:

1. **The full suite**: steps 1 and 2, on the archived state. Any new failure keeps the milestone open.
2. **Coverage**: a row per requirement of the milestone that isn't dropped, `| ID | Covered by | Evidence row | Result |`. A row passes when its `Covered by` link names an archived plan that exists (`docs/plans/<date>-<slug>.md`) and that plan's stage reports (`stage-*/report.md`, not a `milestone-*` file) hold a `pass` row tagged with the ID, with no later failing re-run of it. A requirement the charter backfilled, from a plan that predates tags, passes instead on the passing row the charter's backfill named for it (listed in the charter commit's message: `git log --grep Backfill -- docs/ROADMAP.md`), and goes into the fit sample. A blank cell, a link to a missing plan, or no such row is a gap: that row fails.
3. **Evidence fit**, judged by a fresh agent that built nothing, under every Agents level (under `lean`, the only one running). Give it the full list of the milestone's non-dropped requirements; it picks its own sample: at least five, or all if fewer, plus every backfilled requirement and every one proven only by hand (a run, a request, a screenshot rather than a test). Brief it with each requirement's text as the ledger states it and the paths of its evidence files (the stage reports and the files they link), not the Result column, the builder's wording or your view. It reads the evidence, re-runs at least one proof itself, and says per ID whether the evidence shows the requirement delivered as written, and what's missing where it doesn't. Its sample, its re-run and its answer per ID go in the file.

The milestone passes only when all three do, and `jbit:review`'s milestone review then finds nothing to fix now (its findings go in the same file). A failure is reported as fail, never dropped: the box stays unticked, and `jbit:plan` turns it into the plan's next stages.

## On Codex CLI

JBIT was written for Claude Code; this copy is generated for OpenAI Codex CLI. Where the text or the hook's messages use Claude's names, read them this way:

- **Skills.** Invoke a `jbit:<name>` skill by typing `$jbit:<name>` (for example `$jbit:plan`); that is the form Codex recognises. A typed `/jbit:<name>` or `$<name>` isn't an invocation: the model may find the skill from its description, but nothing guarantees it. When a skill says to run another JBIT skill, open that skill's `SKILL.md` and follow it.
- **Agents.** An Agent call is Codex's `spawn_agent`: `task_name` (lowercase letters, digits and underscores) and `message` (the brief) are required. Pass `model` and `reasoning_effort` only as the plan's Models line sets them, and leave out what it doesn't set; the child then inherits the session's. Give a verifier or reviewer `fork_turns: "none"`, so it starts without this session's history and sees only the brief and the code. Wait with `wait_agent`; `send_message`, `followup_task`, `list_agents` and `interrupt_agent` steer it. JBIT's role agents don't ship on Codex: brief a plain `spawn_agent` with the role.
- **No worktree isolation.** `spawn_agent` has no `isolation: "worktree"`. Build leaves one at a time in the main tree, or in parallel only when each builder owns files no other touches; there is no branch to merge back.
- **Questions.** Where a skill says to ask the user (AskUserQuestion on Claude Code), ask in the chat and wait for the reply.
- **Reviews.** `/code-review` and `/security-review` are Claude Code commands. Here, run a fresh `spawn_agent` with `fork_turns: "none"`, briefed with the same lenses (correctness, then security), and triage what it finds.
- **Instructions.** Codex loads `AGENTS.md`, not `CLAUDE.md`. Where a skill reads or writes `CLAUDE.md`, use that file, and read it yourself at the start of a session.
- **Hooks.** JBIT's hooks run only once the user trusts them (at startup or through `/hooks`), and again after every JBIT update. Without trust there is no `## Now` in context, no gates and no carry-on, and nothing says so.
- **Script paths.** `<verify skill folder>` in a skill's command is a placeholder: put in the folder holding the verify skill's `SKILL.md` in the installed JBIT plugin, never a path inside the project (a project's own `scripts/capture.mjs` isn't JBIT's). Run the script by that full path from the project, so its other paths (`--out docs/evidence/…`) stay relative to the project.
- **Tools.** Bash → `exec_command` (hooks see it as `Bash`); Edit → `apply_patch`; Write → `apply_patch` (`*** Add File:`); Read → `exec_command` (`cat`, `sed -n`); Glob → `exec_command` (`rg --files`, `find`); Grep → `exec_command` (`rg`); Agent → `spawn_agent`; Skill → `$jbit:<name>` (or open the skill's SKILL.md and follow it). Edits go through `apply_patch`; the guard covers it and the shell alike.
