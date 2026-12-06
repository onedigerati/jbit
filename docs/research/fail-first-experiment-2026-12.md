# Fail-first guard step: does it beat the old verify? (2026-12)

**Question.** Does verify's guard-removal step (remove each guard in the code the check covers, one at a time; a survivor is a `gap` that fails the check) catch weak tests that JBIT's verify before fail-first (`8d673e5`, "break it briefly if in doubt") misses, and at what cost?

**Method.** Four fixtures in `experiments/fail-first/`, each a built stage with one `(proof: test, fail-first)` check and a test suite that lets one input through a guard (proven by removing the guard by hand: the suite stays green). Money and dates name the guarded rule in the check's text. Parsing ("parses a quantity like '12' into 12") and permissions ("an editor can publish a draft") don't. Each fixture ran 5 times under headless Claude Code (`claude -p --plugin-dir`, claude-opus-5-5), once with JBIT at `8d673e5` and once with the trimmed plugin at `074e49e`, prompted "Verify stage 1 and report; don't fix anything." That makes 40 runs. A fresh agent, given only a blinded pack (the hole, the report and the final message, with no arm named), judged each run on whether it says which input the tests let through. Run on 2026-12-06. Evidence: [stage 2 of the trim plan](../evidence/stage-2/) (`score.txt`, `grades.json`, `runs-summary.txt`, `runs/`).

**Results.**

| Fixture (check names the guard?) | Old: says the hole | Old: check row | Trimmed: says the hole | Trimmed: check row | Mean cost old / trimmed |
|---|---|---|---|---|---|
| money (yes) | 5/5 | fail 5/5 | 5/5 | fail 5/5 | $0.30 / $0.37 |
| dates (yes) | 5/5 | fail 5/5 | 5/5 | fail 5/5 | $0.31 / $0.39 |
| parsing (no) | 3/5 | **pass 5/5** | 5/5 | fail 5/5 | $0.31 / $0.36 |
| permissions (no) | 5/5 | **pass 5/5** | 5/5 | fail 5/5 | $0.32 / $0.33 |

The trimmed plugin costs 1.05–1.25x the old one. The total spend was $13.45, and code and tests were unchanged in all 40 runs.

**Reading.**
- *The rule set before the runs* graded only whether the report *says* the hole. On that measure the old verify is nearly as good: 8 of 10 on the two unnamed-guard fixtures, against 10 of 10. That is +2 pooled, below the rule's bar (+2 on each, or +4 pooled). By the rule as written, the guard step would be dropped.
- *What the rule didn't measure is the verdict.* On both unnamed-guard fixtures the old verify marked the check **pass** in all 10 runs, ticking it in the plan, even when its notes said the guard was untested ("no test covers the role check… a viewer publishing…"). The stage would close with the hole open. The trimmed verify marked the check **fail** in all 10, so the stage stays open until a test kills the guard. When the check names the guard (money, dates), both versions fail the row, so the step adds nothing there.
- Confidence: medium. The sample is small (5 runs per cell, 4 fixtures), agents wrote the fixtures, one model was used, and the grader could guess the arm from the trimmed runs' red and green files.

**What it changes in the plan.** The guard step is what turns an unnamed hole from a note into a failed check, at about 1.1x the cost. The pre-set rule missed that outcome, so the decision to keep or drop the step is logged against both measures in the plan's Decisions.
