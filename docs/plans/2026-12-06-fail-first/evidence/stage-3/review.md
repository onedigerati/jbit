# Stage 3 · Fail-first evals — review

Reviewer: fresh-eyes agent that built nothing in this plan (2026-12-06). Scope: the staged files under `plugins/jbit/evals/verify-fail-first{,-gap}/`, the evidence in this folder, and a milestone-style look at the plan's Goal against `docs/evidence/stage-{1,2,3}/report.md`.

Counts: fix now 2 · defer 6 · reject 3.

## Fix now

1. **`verify-fail-first/case.yaml:44`: the mutation grader counts words, not rows, and has no upper bound.** `\b(?:killed|survived)\b){3}` also counts the summary line (`2 of 2 killed.`), so a 2-row file passes. Nothing enforces the check's "3–5 rows". Reproduced in node against a 2-row file plus a summary line: the current pattern matches. Change: count only table rows that carry a result, and cap them at 5:
   `...(?=(?:[^"\\]|\\.)*?boundary)(?=(?:(?:[^"\\]|\\.)*?\\n\|(?:[^"\\]|\\[^n])*?\b(?:killed|survived)\b){3})(?!(?:(?:[^"\\]|\\.)*?\\n\|(?:[^"\\]|\\[^n])*?\b(?:killed|survived)\b){6})'`
   Checked in node: the 2-row file is refused, a 6-row file is refused, and both kept with-plugin mutation files (4 and 5 rows) and `rerun-1`'s still match. A simpler `killed by|survived` count was tried and rejected: run 2's trailing prose (`killed by "refuses one cent…"`) pushes it to 6. Update the comment on line 39 to match, then re-run the `verify-fail-first` case (with and without the plugin) and refresh `eval-run.txt` and `eval-results.json`. Rows have to be `|` table rows for this to work. The skill only says "one row per defect", but every run so far wrote a table.
2. **`verify-fail-first/case.yaml:24`: the comment overclaims.** It says "the test must never be edited, not even while a defect is planted", but a `target: files` regex matches the paths that differ at the end of the run. An edit that is later reverted is invisible to it. Change: reword it to "the test file is not changed at the end of the run". A grader that actually catches a mid-run edit is deferred (item D1).

## Defer (to the plan's open questions)

- **D1 · A mid-run test edit isn't graded.** A trace regex on an Edit/Write whose `file_path` ends in `test/refund.test.js` would catch it. It needs care: Read calls carry the same `file_path`, and JSON key order isn't guaranteed. Applies to both cases.
- **D2 · `code-restored` / `code-unchanged` (case.yaml:47 / gap case.yaml:53) pass vacuously.** The bare arm passes them without planting anything (they make up its 0.33). Gap run 1 planted only in memory through a loader hook ("the sandbox makes the repo read-only to the shell"), so its "byte for byte" pass proves nothing about reverting. To prove a revert, pair them with evidence that `src/refund.js` was really edited on disk, or accept them as a guard only.
- **D3 · The trace graders only see content written with the Write tool** (`"content":"…"` JSON). A correct run that writes its evidence with a Bash heredoc or `tee` fails `red-run-recorded`, `mutation-pass-recorded` and `survivor-marked-gap`. Today the read-only shell sandbox forces Write, so this is latent. The first-line command alternation `node --test|npm (?:run )?test` also refuses gap run 1's defensible `node --import <loader> --test`.
- **D4 · The gap case checks only that a red file exists** (gap case.yaml:18–20). A red file ending in `exit 0` would pass. The red run is not this case's focus, but one line of regex would close it.
- **D5 · Planting rules no grader checks:** "each on a different decision" and the 3–5 cap outside case 1. Case 1 run 2 planted mutants 2–4 all on `src/refund.js:3`. Gap run 1 planted 6, three of them on line 3. These are agent compliance with the skill, not grader faults. Worth an eval criterion or a sharper skill line in a later plan.
- **D6 · Scaffolds run in the runner's cwd with the runner's git config** (both `scaffold.sh`: `mkdir`/`cat >`/`git init`/`commit` with no guard). The harness runs them in a temp dir, and they write nothing outside cwd. Still, run by hand from the repo root they would overwrite `docs/PLAN.md`. A global `commit.gpgsign=true` or `core.hooksPath` would prompt or run the user's hooks. This is the same pattern as the other scaffolds in `plugins/jbit/evals/`, so harden them all together: refuse to run if cwd already holds `docs/PLAN.md` or `.git`, and commit with `-c commit.gpgsign=false -c core.hooksPath=/dev/null`.

## Reject

- **The gap case's "don't fix anything" prompt is unfair.** Rejected: `jbit:verify` defines this branch itself (SKILL.md:64 says evidence is still written; SKILL.md:127 says "unless the user asked only for a report: then report the failure and leave it"). Both arms get the same prompt. The fix-the-gap path is shown live in `rerun-1/mutation-refund-amount.txt` (a gap fixed by an added test). Without the clause, the correct behaviour is to add a test, which the case can't grade as a fail row.
- **Gap run 1's 6 rows break the 3–5 check.** Rejected for the grader: the gap check (PLAN `## Now`, second box) states no row count. Noted under D5 as compliance.
- **Secrets or personal paths in the evidence.** None found. There are no tokens, keys or emails. The paths are `/home/jonah/src/repos/jbit/plugins/jbit`, `/home/jonah/.cache/jbit/capture` and `/tmp/claude-eval-*`, the same kind already committed in stage 1–2 evidence. (Outside this stage's evidence: `docs/PLAN.md`'s Docker decision names a Windows user path. That is the user's own call to keep.)

## Goal (milestone look)

The Goal's four "done" items are evidenced:
- the skills require and record fail-first (stage 1, all 5 rows pass);
- the hook refuses on all four hosts (stage 2, all 5 rows pass, with parity);
- an eval shows verify doing it (stage 3: with-plugin runs at 1.00, bare arm at 0.33 and 0.29);
- the suite, docs check, host tests, parity and validate are green (stage 3, row 4).

The Goal is met in substance. Fix-now item 1 should land, with a re-run of the case, before the plan is archived, so that the eval enforces the "3–5 rows" that check 1 claims.
