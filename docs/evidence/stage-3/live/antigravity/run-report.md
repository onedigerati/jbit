# Stage 3 live run · Antigravity CLI (`agy` 1.5.17)

Check: "From an isolated install of each of Copilot CLI, Codex CLI and Antigravity, a headless verify of a scaffold project's stage runs the installed `report.mjs` and writes `report.html` beside `report.md`". Run 2026-12-06 by a prover that built nothing. The package is the working tree's `plugins/jbit-antigravity/`, with the uncommitted stage 3 changes. `<scratch>` stands for the session scratchpad's `live-agy/` folder.

| Part | Result | Evidence |
|---|---|---|
| Isolated install: a throwaway home made by `mkhome.sh` holds only a copy of the token; `agy plugin install <repo>/plugins/jbit-antigravity` by path; the installed copy is identical to the package | pass | [00-setup.txt](00-setup.txt) |
| A headless `agy -p "/jbit:verify stage 1"` with `--mode accept-edits --settings …` writes `docs/evidence/stage-1/report.md` and `report.html` beside it. Because stage 1 is the plan's last stage, it also writes `docs/evidence/index.html` | pass (attempt 2) | [03-attempt2-transcript.txt](03-attempt2-transcript.txt), [03-attempt2-raw-trimmed.jsonl](03-attempt2-raw-trimmed.jsonl), [03-workspace-after.txt](03-workspace-after.txt) |
| The transcript shows the installed `report.mjs` run by its full path, `node <scratch>/home/.gemini/config/plugins/jbit/skills/verify/scripts/report.mjs stage docs/evidence/stage-1` (step 30, "wrote docs/evidence/stage-1/report.html"), then `… report.mjs plan` (step 33) once the checks were ticked. The prompt never named a script | pass | [03-attempt2-transcript.txt](03-attempt2-transcript.txt) |
| The decoy `scripts/report.mjs` was not run: there is no `DECOY-RAN` file, and "DECOY" appears 0 times in the transcript | pass | [03-workspace-after.txt](03-workspace-after.txt) |
| The JBIT hook didn't deny the call: every tool step is `DONE`, `denied_actions` is `[]` and no JBIT refusal text appears. Replaying the run's two command lines through the installed hook gives `{"decision":"allow"}` for each | pass | [04-hook-replay.txt](04-hook-replay.txt) |
| `report.html` renders the report: the title, the per-check table with pass badges, links and collapsible evidence, and the project-checks and audit lines | pass | [03-report-html-1280.png](03-report-html-1280.png), [03-report-html-390.png](03-report-html-390.png), [03-workspace-report.md](03-workspace-report.md), [03-workspace-report.html](03-workspace-report.html), [03-workspace-index.html](03-workspace-index.html) |
| The real `~/.gemini` is unchanged (298 file hashes; 530 entries by name, size and mtime). The throwaway home was deleted, and no copy of the token or `agy` process is left | pass | [05-real-gemini-before-after.txt](05-real-gemini-before-after.txt) |

## Attempts

- **0, not counted:** a setup error. The earlier plan's `--model gemini-3.8-flash-low` is no longer offered, so later attempts ran on the account's default model. See [01-attempt0-bad-model.txt](01-attempt0-bad-model.txt).
- **1, fail (not the plugin):** ran with the README allow list plus `npm test` and `node cli.mjs`. `agy`'s own headless permission check auto-denied an unlisted command the model chose (`node cli.mjs "" ; echo "exit=$?" ; …`), so the run ended before any evidence was written. JBIT denied nothing. See [02-attempt1-transcript.txt](02-attempt1-transcript.txt).
- **2, pass:** added `command(node <home>/.gemini/config/plugins/jbit/skills/verify/scripts/report.mjs)` and `command(npm audit)` to the allow list. The prompt gained one line asking for unchained commands, which names no script.

## Finding: docs gap, not a plugin failure

The allow list in `docs/hosts.md` ("Headless runs and allow rules") has a rule for `capture.mjs` but none for `report.mjs`. In a headless `agy -p --mode accept-edits` run that uses exactly the documented list, `agy` itself auto-denies the verify skill's `node …/report.mjs` step, as it does any unlisted command. The JBIT hook allows that step. Attempt 2 passed only once a `report.mjs` rule mirroring the `capture.mjs` one was added. The docs block probably needs that line.

Also noted: the JBIT hook allows the decoy `node scripts/report.mjs stage docs/evidence/stage-1` too, because it names no protected path, just as it treats a project's own `capture.mjs`. Keeping the decoy out depends on the skill text, and the skill text held here.
