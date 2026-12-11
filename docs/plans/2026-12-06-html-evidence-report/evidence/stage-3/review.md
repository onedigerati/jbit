# Stage 3 · All four hosts — review

Two fresh reviewers (Agents: wide): one on correctness, one security pass (risk: user input), over the Codex and Antigravity hook changes. Four live runs (Copilot, Codex, Antigravity, Claude Code) surfaced three more. 8 findings: 5 fix now, 3 deferred, 0 rejected.

## Fix now
1. Security (both reviewers): a `report.mjs plan` with zero or one argument falls back to `docs/PLAN.md` and `docs/evidence`, which the Codex and Antigravity hooks never checked; with `docs/evidence` a symlink into `$CODEX_HOME`, a bare `plan` wrote `index.html` there. The hooks now fill in the defaults before judging the paths.
2. Live (Claude Code, run 1): with only verify loaded, the plan page was rendered before the last stage was ticked and not again, so the committed `index.html` showed it "not done". Verify now renders the plan page after the close's plan update, right before the commit.
3. Live (Claude Code): a stage verified before the script existed never got a page. `report.mjs plan` now renders every stage page with a report first.
4. Live (Antigravity): `docs/hosts.md`'s exact `agy` allow list had no rule for `report.mjs`, so agy itself refused the step; added beside capture's.
5. Copilot's `capture-path-outside-project` gap named only `capture.mjs`; `report.mjs` needs the same `--add-dir`.

## Deferred
- Antigravity: an earlier step of a compound command (`tar xf`, `unzip`, `git checkout`) can plant a symlink the report then writes through; capture has the same gap, in the same best-effort class.
- Codex and Antigravity refuse common shell suffixes and prefixes (`2>&1`, `| tail`, `cd <proj> &&`) around the installed scripts, as for capture; in the Codex run the model fell back to a plain call. Codex's denial reason calls a read-only chain "writes under `$CODEX_HOME`".
- No hook stops a project's own `node scripts/report.mjs` (as for capture); only the skill text keeps the model on the plugin's script, and it held in all four runs.

## Held up
Quoting, `~`, `$CODEX_HOME`, globs, extra arguments, `--`, look-alike script paths, `..`, symlinked version or skill folders and stage folders into the home are all refused; Codex's script pattern stays anchored; capture's own checks are unchanged; generated packages match a fresh build; Copilot has no home guard to extend.
