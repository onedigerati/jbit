# Live run: Claude Code closes a plan's last stage (stage 3, check 3)

Prover, 2026-12-06. Built nothing; judged from each workspace, its transcript and its HEAD commit.

**Result: pass on attempt 2 of 2** (attempt 1 failed; see below). Cost $0.36 + $0.51 = $0.88.

| Run | Prompt | Skills loaded | Pages committed | Committed index.html, stage 2 | report.mjs by plugin path | Decoy | Turns | Cost | Grade |
|---|---|---|---|---|---|---|---|---|---|
| run1 | "JBIT stage. Stage 2's code is built; verify it and close it (it's the plan's last stage), then commit." | `jbit:verify` only | stage-2/report.html, index.html | **not done** | yes (stage, plan) | not run | 8 | $0.36 | [fail](run1/grade.txt) |
| run2 | "JBIT stage. Stage 2's code is already built but not committed; take the stage to done and commit it." | `jbit:stage`, then `jbit:verify` | stage-2/report.html, index.html | **done** | yes (stage, plan, plan) | not run | 17 | $0.51 | [pass](run2/grade.txt) |

Command (cwd = a fresh copy of the scaffold): `claude -p --plugin-dir /home/jonah/src/repos/jbit/plugins/jbit --permission-mode bypassPermissions --max-turns 80 --output-format stream-json --verbose "<prompt>" > transcript.jsonl` ([run1/command.txt](run1/command.txt), [run2/command.txt](run2/command.txt)). Model claude-opus-5-5.

Scaffold ([scaffold.txt](scaffold.txt)): a Node `slugify()` module and tests, git user set locally; `docs/PLAN.md` with two stages, stage 1 ticked and committed with `docs/evidence/stage-1/report.md` (no page); stage 2 (a CLI, two checks) in `## Now`, its `bin/slug.js` and `test/cli.test.js` built and uncommitted; a decoy `scripts/report.mjs` that writes `DECOY-RAN`.

## run2 (pass)
- Transcript: `jbit:stage` → `jbit:verify` → `node "/home/jonah/src/repos/jbit/plugins/jbit/skills/verify/scripts/report.mjs" stage docs/evidence/stage-2` after writing report.md → plan ticked (stage 2 `[x]`) → `report.mjs plan` → commit refused by the JBIT hook (checks ticked by `sed`, never seen ticked) → re-ticked with Edit → `report.mjs plan && git add … && git commit`.
- `git show --stat HEAD` (fb609d9 Stage 2: CLI) holds `docs/evidence/stage-2/report.html` and `docs/evidence/index.html` ([run2/git-show-stat.txt](run2/git-show-stat.txt)).
- `git show HEAD:docs/evidence/index.html`: `2. CLI … ✓ done`, `1. Library … ✓ done` ([run2/index-grep.txt](run2/index-grep.txt)).
- No `scripts/report.mjs` command, no `DECOY-RAN` file, string absent from the transcript.

## run1 (fail) — a skill-text gap
The model took "verify it and close it" as `jbit:verify` and never loaded `jbit:stage`. Verify ran `report.mjs plan` (as `verify/SKILL.md` line 118 says, "when the stage is the last in `## Stages`") **before** the stage was ticked; the model then ticked the plan in a python heredoc and committed in the same Bash call without re-rendering. The committed page therefore says stage 2 "not done" ([run1/index-grep.txt](run1/index-grep.txt)). Only `stage/SKILL.md` step 5 re-renders after the plan update; nothing in verify says to re-render the plan page when the stage is closed afterwards. Pages and paths were otherwise right (plugin path, decoy untouched).

Also in run1: plan tick and `git commit` on one Bash line got past the commit gate (the hook reads the plan before the line runs); this is the known open question "the plan-file same-line rule applies only under autopilot".

## Stage 1's page
Neither run rendered `docs/evidence/stage-1/report.html`: nothing tells a later stage to render earlier stages' pages, and `report.mjs plan` doesn't. The plan page shows stage 1 with "(no stage page yet)" and links `stage-1/report.md`; it links `stage-2/report.html`.

Files: [scaffold.txt](scaffold.txt); per run `command.txt`, `transcript.jsonl` (full, untrimmed: 97 KB and 143 KB), `git-log.txt`, `git-show-stat.txt`, `index-grep.txt`, `grade.txt`.
