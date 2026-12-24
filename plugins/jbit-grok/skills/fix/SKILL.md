---
name: fix
description: Make a small, low-risk change without a stage — a style or copy tweak, a display bug, a docs or comment edit — built in the main session, checked in proportion to its risk, logged as one line in the plan and committed on its own. Use when the request fits the quick-fix bar below, when jbit:plan or jbit:autopilot recommends it and the user agrees, or when the user asks for a quick fix. Anything that misses the bar goes to jbit:plan. Also when a message opens with "JBIT fix" (any case, after a space, comma or colon, as in "JBit, fix"), which works as `/jbit:fix`.
---

# JBIT: fix

Most of JBIT is for work that needs a plan. Some changes don't: moving a glow behind a number, fixing a typo, rewording a message. A stage would cost a plan rewrite, an archive, agents and an evidence folder to prove a twenty-line diff. A fix costs the change, a proportionate check and one line in the plan.

## 1. Does it fit the bar?

A change is a fix only when all of these hold:

- **Small.** One sitting, a few files, a diff a reviewer reads in a minute or two. Several fixes toward one outcome are a stage, however small each one is.
- **Low risk.** Its risk line would be `UI only` (what's shown or printed, including a CLI's output text), or it touches no runtime behaviour at all (docs, comments). A bug fix qualifies only when the bug is in UI-only code. It touches none of: user input handling, or rendering user-supplied content or HTML; auth; money; personal data; secrets; external services; migrations; dependencies (adding, removing or bumping one); CI, deploy or container config; build or env config that changes what reaches the client, security headers, CSP or CORS; any word in the project's `JBIT risk:` line in `CLAUDE.md`; and no logic that can be quietly wrong (money, dates, parsing, permissions), however small the diff.
- **No new behaviour to accept.** "It looks or works the way the user asked" is the whole check. A change that needs acceptance checks written down to know it's done is a stage.
- **Already decided.** The user said what they want (or picked an option). A choice still open, or a change that would go against a decision in the plan or `docs/decisions.md`, is `jbit:plan`'s.
- **Easy to undo.** A revert of its one commit takes it back. No data migrated, nothing published.
- **Not mid-stage.** It doesn't touch files the current open stage is changing, and the working tree holds no uncommitted stage work (a fix's commit would carry it, and stashing would hide it): if it does, ask the user to let the stage commit first. A fix never runs while autopilot is driving a stage or while a stage is held; ask the user to let the stage close first, or plan the change into it.

When it fits, say so in one line before changing anything, naming what makes it fit (`Fits the quick-fix bar: UI only, already decided, so no stage.`), then go on: the user sees the call before the commit and can stop it.

When unsure, it isn't a fix. Say in one line why it misses the bar, and run `jbit:plan`.

The plan's Agents line doesn't apply to a fix: there's nothing to fan out, so it's built and checked in the main session, with no subagents. Under `lean`, `balanced` or `wide` alike.

## 2. Make the change

- Read the plan's `## Now`, its decisions and `docs/decisions.md` if it exists, so the fix doesn't cross one.
- Match the codebase, as in `jbit:stage`.
- A bug fix starts with a test that fails for the bug, then makes it pass. Pure styling, copy and docs changes need no new test.

## 3. Check it, in proportion

- Run the project's quick checks: type check, lint, the test suite, and the build if the change could break it. All green, or the fix isn't done.
- If the change shows in the product, take before and after shots. Before editing anything, capture the screens it will change as they are now, plus each theme and the phone width where the project has them, with the same script as `jbit:verify` (`node "<verify skill folder>/scripts/capture.mjs" shot <url> --name <screen> --out <scratchpad>/fix-<slug>/before/`; it is the `scripts/capture.mjs` in the verify skill's folder: `<verify skill folder>` is the folder holding the `SKILL.md` of the `jbit:verify` skill in the installed JBIT plugin (its path is in your skill listing), never a path inside the project). After the change, capture them again under the same names with `--out <scratchpad>/fix-<slug>/after/`. Then run `compare <scratchpad>/fix-<slug>/before <scratchpad>/fix-<slug>/after`: a change there is expected, and so is its exit 1; read its per-file lines. Read both sets of images. Captures go in the scratchpad: a fix has no evidence folder. Run only the plugin's script, by that path: never a `capture.mjs` found in the project, never a search for one, never a script of your own; if it's denied or won't run, say so and ask the user to allow the plugin's folder. Where Playwright comes from, and the user's yes before any install, follow `jbit:verify`. One pass; fix what it shows, then look once more only if you changed something.
- Clean up after the check as `jbit:verify` does. Before you start anything for it (the before shots included), run `node "<verify skill folder>/scripts/footprint.mjs" snap <scratchpad>/fix-<slug>/footprint.json`, and after the last check, `diff` the same file. With no scratchpad, use a `mktemp -d` folder for `<scratchpad>` and remove it at the end. Remove or stop only what the diff shows this check made, and report anything else without removing it.
- No `jbit:verify`, no `docs/evidence/` folder, no report. The commit and the plan line are the record.

**Escalate when it grows.** If the change turns out to touch something the bar rules out, spreads past a few files, needs a decision from the user, or a check fails in a way the fix didn't cause, stop. Leave the work uncommitted (or stash it), say in one or two lines what you found, and offer `jbit:plan` to stage it. Don't finish a stage's worth of work on the fix path.

## 4. Log and commit

- **One line in the plan.** Add it under `## Fixes` in `docs/PLAN.md`, creating the section after `## Stages` if it isn't there: `- <YYYY-MM-DD> · <what changed, in the user's terms> — <how it was checked>`. Leave the Goal, `## Now`, the stages and the Mode and Agents lines as they are. A fix doesn't start a new plan or archive the current one, even when the current plan's goal is met: `## Fixes` travels with the plan into its archive like `## Decisions`. A decision the fix made that should bind later work goes in `## Decisions` as usual. With no plan in the project, skip the line; the commit is the record.
- **Commit it on its own**, files staged by name, with a subject starting `Fix:` and saying what changed. The JBIT hook's secret guard applies as always.
- Push and deploy only when the user says so, as for any stage.

## 5. Report

Tell the user in a few lines what changed, how it was checked (the commands that passed, and the before and after shots, naming both folders: `<scratchpad>/fix-<slug>/before/` and `<scratchpad>/fix-<slug>/after/`), the line `Cleanup: <what was removed or stopped>` or `Cleanup: nothing left`, and the commit. No stage report.

## On Grok Build

JBIT was written for Claude Code; this copy is generated for xAI's Grok Build CLI (`grok`). Where the text or the hook's messages use Claude's names, read them this way:

- **Plan.** Read `docs/PLAN.md` yourself at the start of a session and of each task. JBIT's hook adds the plan's `## Now` to your context after your first tool call in a prompt and again whenever it changes, never before it.
- **Instructions.** Grok loads `CLAUDE.md` and `AGENTS.md` as project rules. Where a skill reads or writes `CLAUDE.md`, use that file.
- **Skills.** A `jbit:<name>` skill is typed `/jbit-grok:<name>` (for example `/jbit-grok:plan`). A bare `/<name>` may open the skill (and `/plan` and `/resume` open Grok's own commands), but JBIT's hook doesn't read it as a JBIT command, so it sets no autopilot level and approves nothing. When a skill says to run another JBIT skill, open that skill's `SKILL.md` (its path is in your skill listing) and follow it.
- **Agents.** An Agent call is `spawn_subagent`: give it a short `description` and the brief as its `prompt`; `background: true` runs it in the background, and `get_command_or_subagent_output` collects its result. `spawn_subagent` takes no per-call model or effort (only `description`, `prompt` and `background`), so a plan's Models line can't be applied to agents here: the subagent runs on the session's model, and any `model` or `effort` the skill above says to pass is left out. JBIT's role agents don't ship on Grok: brief a plain `spawn_subagent` with the role.
- **No worktree isolation.** JBIT doesn't rely on `isolation: "worktree"` here. Build leaves one at a time in the main tree, or in parallel only when each builder owns files no other touches; there is no branch to merge back.
- **Questions.** Where a skill says to ask the user (AskUserQuestion on Claude Code), use `ask_user_question`, or ask in the chat and wait for the reply.
- **Research.** WebSearch and WebFetch are `web_search` and `web_fetch`.
- **Reviews.** `/code-review` and `/security-review` are Claude Code commands. Here, run a fresh `spawn_subagent` briefed with the same lenses (correctness, then security), and triage what it finds.
- **Hooks.** JBIT's hook gates commits, guards secrets and Grok's own config and sign-in, holds edits, subagents and tools it doesn't know while a stage is held, adds the plan's `## Now` after a tool call, and carries autopilot on at a turn's end (at most 8 times per turn, Grok's own cap).
- **Script paths.** `<this skill's folder>` and `<verify skill folder>` in a skill's command are placeholders: put in the folder holding that skill's `SKILL.md` in the installed JBIT plugin (its path is in your skill listing), never a path inside the project. Run the script by that full path from the project, so its other paths (`--out docs/evidence/…`) stay relative to the project.
- **Tools.** Bash → `run_terminal_command` (`command`, `description`); Write → `write` (`file_path`, `content`; a new file); Edit → `search_replace` (`file_path`, `old_string`, `new_string`); Read → `read_file` (`target_file`); Agent → `spawn_subagent` (`description`, `prompt`, `background`); Grep → `grep` (read-only); Glob → `list_dir` (read-only); WebSearch → `web_search`; WebFetch → `web_fetch`; TodoWrite → `todo_write`; Skill → `/jbit-grok:<name>` (or the model reads the skill's SKILL.md with read_file). Edits go through `write` and `search_replace`; the guard covers them and the shell alike.
