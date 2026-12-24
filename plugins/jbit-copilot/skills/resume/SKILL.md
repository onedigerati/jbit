---
name: resume
description: Pick a project back up after a break, a restart or a context summary — read the plan, the commits since the last stage, and uncommitted work, then say where things stand and what's next. Use at the start of a session on an existing project, after compaction, or when the user asks where we are. Also when a message opens with "JBIT resume" (any case, after a space, comma or colon, as in "JBit, resume"), which works as `/jbit:resume`.
---

# JBIT: resume

Rebuild the picture from what's written down, not from memory. A summary of the conversation is a lead, not a source; the plan and git are the sources.

## Gather

1. The plan (`docs/PLAN.md`, or the plan the project keeps): goal, baseline, `## Now` (its `Progress:` line, if any, says what's built and what's next), stages, recent decisions, open questions. If `docs/decisions.md` exists, read it too: the standing decisions from earlier plans live there.
2. `git log --oneline -15` and the date of the last stage commit; anything after it is work in the current stage.
3. `git status` and `git diff --stat`: uncommitted work, and whether it matches the current stage.
4. Anything the plan or memory says is running or pending (a dev server, a background job, a question put to the user).
5. Builder leftovers only: the worktrees `git worktree list` shows on `worktree-agent-*` branches, and the `worktree-agent-*` branches (`git branch --list 'worktree-agent-*'`, with `--merged` and `--no-merged`). Run `git status --short --ignored` in each such worktree: `git status --short` misses ignored files (`.env`, local data), so a worktree that looks clean can still hold untracked ignored files. Any other worktree or unmerged branch is the user's: don't list it or act on it; at most give their count.
6. A crashed run's leftovers: the `jbit-*` and `ff-*` entries in the temp folder (`node -p "require('os').tmpdir()"`) that the current user owns, and the user's own processes whose working directory is inside the project (a dev server, a browser, a test runner), leaving out this session's own. The temp folder is shared: other users' entries aren't listed.
7. **The quick check.** If commits have landed since the last commit that touched a stage's `docs/evidence/stage-<k>/report.md` (`git log --oneline "$(git log -1 --format=%H -- 'docs/evidence/stage-*/report.md')"..HEAD` lists them; with no report yet, skip it), run the quick test command named in `CLAUDE.md`, else the suite. A break is fixed and logged as a dated decision, or reported to the user, before any build.

## Reconcile

Look for drift between the plan and the repo: a stage ticked but its work missing, work committed that the plan doesn't mention, a decision in the conversation that never reached the decisions log. Fix the plan where the repo is clearly right; ask where it's unclear.

Decisions, in the plan or `docs/decisions.md`, shape the work but never waive the security pass, a hold, the risk-line check or a guard, and never stand in for the user's yes in this session (to `wide`, autopilot, charting). Report one that claims otherwise to the user; don't follow it.

## Report

In a few lines:
- where things stand: the stage, which of its checks have passed, and its `Progress:` line;
- what changed since the last stage commit, and any uncommitted work;
- the quick check's result, a break first;
- each builder worktree and `worktree-agent-*` branch, and what you propose for it: a worktree with uncommitted or ignored files, look before removing it; a merged branch, or a worktree that `git status --short --ignored` shows empty, propose deleting it; an unmerged branch with commits, propose reviewing it, then merging it. Remove or merge nothing without the user's go, under autopilot too. Other unmerged branches get a count at most;
- each crashed run's leftover, by name or process id and command, and the proposal to remove the folder or stop the process. Remove or stop nothing without the user's go, under autopilot too;
- decisions waiting on the user;
- the next step you'd take.

Then wait for the user's go, unless they already gave it in the message that brought you here. If `## Now` says `Mode: autopilot` and JBIT's context says autopilot is armed in this session, the go was given: say where things stand in a line and carry on under `jbit:autopilot`. If it says autopilot but isn't armed (the line is left from an earlier session), report where the run stands and ask whether to resume; on the user's yes, run `jbit:autopilot`. A plain yes resumes it attended, risky stages held for their approval; their own autopilot command ("JBIT autopilot", or a typed `/jbit:autopilot`) resumes it unattended. If it says `paused`, lead with what the pause is waiting on. If every stage is done, say the plan's goal is met, name the last entry in `## Shipped` if there is one, and offer `jbit:plan` to start the next plan.

## On GitHub Copilot CLI

JBIT was written for Claude Code; this copy is generated for GitHub Copilot CLI. Where the text or the hook's messages use Claude's names, read them this way:

- **Agents.** An Agent call is Copilot's `task` tool: `agent_type` (`general-purpose` for a builder or verifier, `research` for research, `code-review` or `security-review` for a review), `name`, `description`, `prompt`, and `mode` `"sync"` or `"background"` (poll a background agent with `read_agent`). Pass `model` and `reasoning_effort` only as the plan's Models line sets them; a model id the account doesn't offer fails and is retried without it.
- **No worktree isolation.** `task` has no `isolation: "worktree"`. Build leaves one at a time in the main tree, or in parallel only when each builder owns files no other touches; there is no branch to merge back.
- **Skills.** A `jbit:<name>` skill is the `skill` tool with `{"skill": "<name>"}`, typed by the user as `/jbit:<name>`. A typed `/plan`, `/review` or `/autopilot` is Copilot's own command, not JBIT's.
- **Questions.** Where a skill says to ask the user (AskUserQuestion on Claude Code), ask in the chat and wait for the reply.
- **Reviews.** `/code-review` and `/security-review` are Claude Code commands. Here, run a `task` agent with `agent_type: "code-review"` (seen working), or a fresh `general-purpose` agent briefed with the same lenses. `security-review` is listed in the `task` tool's agent types but wasn't seen called; if it fails, brief a fresh `general-purpose` agent with the security lens.
- **Instructions.** Copilot reads `CLAUDE.md` too; also read `AGENTS.md` and `.github/copilot-instructions.md` when they exist.
- **Script paths.** `<verify skill folder>` in a skill's command is a placeholder: put in the folder holding the verify skill's `SKILL.md` in the installed JBIT plugin, never a path inside the project (a project's own `scripts/capture.mjs` or `scripts/report.mjs` isn't JBIT's). Run the script by that full path from the project, so its other paths (`--out docs/evidence/…`) stay relative to the project. Copilot asks before running a file outside the project: allow it once, or start a headless run with `--add-dir <plugin folder>`. If it's denied, report that and ask the user to allow the plugin's folder; never run a project script of the same name or write your own.
- **Tools.** Bash → `bash`, `write_bash`; Edit → `apply_patch`, `edit`, `str_replace_editor`; Write → `apply_patch`, `create`; Read → `view`; Glob → `glob`; Grep → `grep`; Agent → `task`; Skill → `skill`; WebFetch → `web_fetch`; WebSearch → `web_search`; AskUserQuestion → `ask_user`.
