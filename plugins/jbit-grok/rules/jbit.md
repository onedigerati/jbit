# JBIT

JBIT (the `jbit-grok` plugin's skills, such as `/jbit-grok:plan`, `/jbit-grok:stage` and `/jbit-grok:autopilot`) runs a project from one plan file, `docs/PLAN.md`.

- **Read `docs/PLAN.md` first.** Its `## Now` section says where the project stands: the current stage, its checks, its risk and its mode. Read it at the start of a session and before any JBIT skill; JBIT's hook adds it to your context after a tool call, but a turn with no tool call gets nothing beyond this rule.
- **Read `CLAUDE.md`.** A project using JBIT keeps its working rules in `CLAUDE.md` at the repo root. Read that file if it exists and follow it. Where a skill reads or writes `CLAUDE.md`, use that file, not `AGENTS.md`.
- **Skills.** Type a skill as `/jbit-grok:<name>` (for example `/jbit-grok:plan`, `/jbit-grok:autopilot`). A bare `/<name>` may open the skill (and `/plan` and `/resume` open Grok's own commands), but JBIT's hook doesn't read it as a JBIT command, so it sets no autopilot level and approves nothing. Where a skill names another as `jbit:<name>`, open that skill's `SKILL.md` and follow it.
- **Host names.** Each JBIT skill ends with an "On Grok Build" section that maps the names its text and its hook's messages use to this host's tools. Read it before acting on a skill.
