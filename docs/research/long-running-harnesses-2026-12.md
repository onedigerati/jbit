# Effective harnesses for long-running agents

## Question
What does Anthropic's engineering post "Effective harnesses for long-running agents" recommend for agents that work across many context windows, and which of its findings does JBIT not already cover?

## Answer
The post (Justin Young, Anthropic Engineering, 2025-11-26) builds a two-prompt harness for a long coding job (a claude.ai clone with Opus 4.5 and the Claude Agent SDK). Compaction alone fell short. Agents tried to one-shot the app and ran out of context mid-feature, or a later session saw progress and declared the job done.

What it does:
- **Initializer session.** It writes `init.sh` (starts the dev server), `claude-progress.txt` (a log of what each session did), an initial git commit, and a JSON feature list (over 200 entries, each with `category`, `description`, `steps` and `passes: false`).
- **Coding sessions.** Each works on one feature, commits with a descriptive message, and updates the progress file.
- **Fixed checks.** Coding agents may change only the `passes` field: "It is unacceptable to remove or edit tests because this could lead to missing or buggy functionality." The team chose JSON over Markdown because the model was less likely to change or overwrite it.
- **Start-of-session routine.** `pwd`, read the progress file and `git log`, read the feature list and pick the top unfinished feature, start the server via `init.sh`, and run a basic end-to-end check. If the app is broken, fix it before starting new work, because a new feature on a broken app makes it worse.
- **Testing like a user.** Claude marked features done after unit tests or `curl` without end-to-end checks. Browser automation (Puppeteer MCP), with an explicit instruction to test as a user would, "dramatically improved performance". Known limits: vision, and browser-native `alert` dialogs, which the agent couldn't see, so features using them were buggier.
- **Open questions.** One general agent vs specialised testing, QA or cleanup agents; fields beyond web apps.

What JBIT already covers: the plan (initializer), stages with checks (feature list), `PLAN.md` plus git and `jbit:resume` (progress file), one stage at a time, run commands in `CLAUDE.md` (`init.sh`), `jbit:verify` driving the running app, and the commit gate against early "done".

Not covered (each became a stage in the [harness hardening plan](../PLAN.md)):
1. A stage's checks can be reworded or dropped before they're ticked, and the gate judges the latest text.
2. No check that the product still works before a stage builds or after a resume.
3. Resume doesn't look at builder worktrees or unmerged branches after a crash, and keeps no progress line within a stage.
4. `capture.mjs` handles no browser dialogs, and Playwright dismisses them silently ([note](playwright-dialogs-2026-12.md)).

## Sources
- https://www.anthropic.com/engineering/effective-harnesses-for-long-running-agents — read 2026-12-11 by a web-fetch agent this session; the share link the user gave (https://share.google/59R2wHj5JlSfEUD7Q) redirects through Google and wasn't followed.

## Confidence
High for what the post says, which a fetch read directly. The mapping to JBIT comes from reading JBIT's skills and `hooks/register.ts`.

## What it changes in the plan
The plan's four stages (check-change gate, smoke check and resume recovery, dialog logging, all four hosts). Not adopted: a JSON feature list (the hook already gates ticks, and JSON would split the one readable plan), and a separate initializer or `init.sh` (`jbit:plan` and `CLAUDE.md` already do that).
