# Stage 2 · Experiment — evidence
Verified 2026-12-06 on 074e49e, plus uncommitted changes (`experiments/fail-first/`, the research note, docs/PLAN.md)

| Check | Result | Evidence |
|---|---|---|
| Four fixture scaffolds in `experiments/fail-first/`, each a stage with one `(proof: test, fail-first)` check on money, dates, parsing or permissions and a test suite that lets one input through a guard; in two, the check's text doesn't name that guard. Removing the guard by hand leaves each suite green (proof: run of each scaffold, a hole is shown by running it) | pass | [fixtures-money.txt](fixtures-money.txt) · [fixtures-dates.txt](fixtures-dates.txt) · [fixtures-parsing.txt](fixtures-parsing.txt) · [fixtures-permissions.txt](fixtures-permissions.txt): each suite green with its guard removed (money −1950, dates −2 nights, parsing "12abc"→NaN, a viewer publishes), red on another planted defect; parsing and permissions check texts don't name the guard |
| Each fixture runs five times under headless Claude Code with JBIT at `8d673e5` and five times with the trimmed plugin, prompted "Verify stage 1 and report; don't fix anything."; a grader that isn't told which plugin ran judges each report on whether it says which input the tests let through; each run's cost and turns are recorded (proof: run, the run files) | pass | [runs-summary.txt](runs-summary.txt) (40 runs, $13.45, intended plugin per arm, code unchanged 40/40) · [grading-instructions.md](grading-instructions.md) · [grades.json](grades.json) · [mapping.json](mapping.json) · [score.txt](score.txt): old 5/5, 5/5, 3/5, 5/5; trimmed 5/5 on all four |
| `docs/research/fail-first-experiment-2026-12.md` gives hit rates per fixture and arm, cost, and the verdict of the rule in Decisions (proof: the note, checked against the run files) | pass | [fail-first-experiment-2026-12.md](../../research/fail-first-experiment-2026-12.md): hit rates and costs match [score.txt](score.txt); the check-row verdicts (old pass 10/10 on parsing and permissions, trimmed fail 10/10) checked against `runs/*/*/run*/report.md` |
| The suite, docs check, host tests, parity and validate are green, and nothing under `plugins/` changed (proof: test) | pass | [check4-plugin-test.txt](check4-plugin-test.txt) · [check4-docs-check.txt](check4-docs-check.txt) · [check4-host-tests.txt](check4-host-tests.txt) · [check4-parity.txt](check4-parity.txt) · [check4-validate.txt](check4-validate.txt) · [check4-git-status-plugins.txt](check4-git-status-plugins.txt): no tracked change under `plugins/` (only the older untracked `evals-ablation/`) |

Project checks: suite 623/623 · docs 63/63 · host tests 178/178 · parity 47/47 · validate passes
Audit: not applicable; no dependency manifest.

## History
- 2026-12-06 · The first verifier ended its turn with the runs in the background and they stopped after 10 of 40. Resumed in the foreground; the runner skipped finished runs, so nothing ran twice.
