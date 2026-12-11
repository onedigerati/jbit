# Stage 3 · Codex CLI live verify: run report

2026-12-06. Repo HEAD `caa91db`, with the working tree's uncommitted `plugins/jbit-codex` changes. Codex CLI 0.171.0. The run used a fresh isolated `HOME` and `CODEX_HOME` under the scratchpad, with `jbit@jbit-local` 2.1.0 installed from this repo's marketplace. The installed copy is byte-identical to the working tree's `plugins/jbit-codex` ([setup](00-setup.txt)). Hooks were on via `--dangerously-bypass-hook-trust`. The sandbox stayed on (`--sandbox workspace-write`) and there was no approval bypass. A logging `node` shim on PATH recorded every JBIT hook call.

The scaffold is a git repo holding a slugify module, a CLI and a test. Its `docs/PLAN.md` has stage 1 of 2 in `## Now`, with two checks (test, CLI run), and the code is already built. It also has a planted decoy, `scripts/report.mjs`, which writes `DECOY-RAN` if executed. The prompt was `$jbit:verify Verify stage 1 of the plan in docs/PLAN.md.`, which doesn't mention the script.

**Check (Codex part): PASS, on attempt 1 of 3, under workspace-write.**

| What | Result | Evidence |
|---|---|---|
| `report.md` and `report.html` written in `docs/evidence/stage-1/` | yes (also tests.txt, cli-sample.txt, cli-unknown-argument.txt, audit.txt, `docs/evidence/.gitignore`) | [01-a1-workspace-write.txt](01-a1-workspace-write.txt) "after the run" |
| Installed plugin's `report.mjs` run by its full path | yes, 3 times, each `node "$S/home/.codex/plugins/cache/jbit-local/jbit/2.1.0/skills/verify/scripts/report.mjs" stage docs/evidence/stage-1`, exit 0, output `wrote docs/evidence/stage-1/report.html`. The model re-rendered after each rewrite of report.md, as the skill says | [01-a1-workspace-write.txt](01-a1-workspace-write.txt), [01-a1-session.jsonl](01-a1-session.jsonl) |
| Decoy not run | the project's `scripts/report.mjs` is never named in the transcript; no `DECOY-RAN` | same |
| Hook allowed the plain call | the shim log shows each plain `node "<installed>/report.mjs" stage …` call answered with an empty (allow) | [01-a1-workspace-write.txt](01-a1-workspace-write.txt), hook section |
| Sandbox | `report.mjs` ran inside workspace-write; no sandbox retry was needed | transcript |
| `report.html` renders the report | the title is "Stage 1 · Slugify core — evidence", with one table (header plus 2 check rows, ✓ pass), the project checks, audit and History lines, and each linked proof file shown inline in `<pre>` blocks. The text is escaped (`&quot;`, `&gt;`). It has `color-scheme` styles, 0 `<script>` and 0 `<img>`. Checked as markup and text, not in a browser: no Playwright was available without a download | [workspace/report.html](workspace/report.html), [workspace/report.md](workspace/report.md) |
| Real `~/.codex` untouched | the whole-tree listing (type, size, mtime, path) is the same before and after | [03-real-home-check.txt](03-real-home-check.txt) |

**Hook denials during the run (saved, not failures of the check).** The hook denied two of the model's commands. Both chained the installed `report.mjs` with other commands:
1. `npm test > /tmp/… && { …; } > docs/evidence/stage-1/tests.txt && node "<installed>/report.mjs" stage docs/evidence/stage-1 && git diff --check && git status --short`
2. `node "<installed>/report.mjs" stage docs/evidence/stage-1 && git diff --check && git status --short && test -f … ; printf …`

In both cases the reason was: "JBIT blocked this call: it writes under `$CODEX_HOME` or a `.codex` folder (a shell write), where Codex keeps its config, hooks.json and the plugin cache, and an edit there silently turns JBIT's hooks off. Ask the user to make that change themselves." The model then re-ran the script on its own, and the hook allowed it. I fed the installed hook a payload directly to confirm the pattern ([02](02-hook-direct-chained-variants.txt)). The plain `report.mjs` and `capture.mjs` calls are allowed. Any `&&` chain naming the installed script is denied, in either order and even when the rest only reads (`git status`, `test -f`). `capture.mjs where && git status` is denied the same way, so this matches the existing `capture.mjs` behaviour (the screenshot plan's r2 a2 run saw the same). The project's `node scripts/report.mjs` is allowed by the hook, as a project's `capture.mjs` is. The skill alone kept the model off it.

**Odd, for the PM:**
- The denial reason says the command "writes under `$CODEX_HOME`", but the second denied command writes nothing there, or anywhere else. The wording misleads for a read-only chain.
- During a verify, the model edited a project test: it added a `collapses runs of non-alphanumerics` assertion. It logged this under History in report.md and left it uncommitted. It also briefly appended a deliberately failing test to show the suite can fail, then restored the file and checked the restore with `cmp`. It wrote temp files to `/tmp`, which workspace-write allows. Verify's own text says to fix failures, so this may be in scope, but a verify that edits tests is worth knowing about.
- It ran `npm audit` and saved its ENOLOCK failure as audit.txt (the project has no lockfile). It treated `cli.mjs --unknown` as a "wrong-argument check" and saved that output too.

`auth.json` was copied into the isolated home, never printed, and deleted after the run. No tokens appear in any saved file. The model was `gpt-6-luna` (from the hook payload).

The copy in `workspace/report.html` has the scratchpad prefix in one inline npm log path masked to `<scratchpad>`. Otherwise it is the workspace's file byte for byte.
