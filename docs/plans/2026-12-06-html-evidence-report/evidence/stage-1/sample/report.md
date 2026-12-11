# Stage 1 · Trim fail-first — evidence
Verified 2026-12-06 on 054e249, plus uncommitted changes (the trim, its review fixes, docs/PLAN.md)

| Check | Result | Evidence |
|---|---|---|
| Verify's fail-first section keeps the red run and the revert (saved copy, `cmp`, `git status` as before), and adds one step: each guard in the code the check covers is removed one at a time, each result a line in `green-<check>.txt`, and a survivor is a `gap` that fails the check. The 3–5 defect pass, the operator list, the mutation-tool section and `mutation-<check>.txt` are gone (proof: test, docs check on the skill text) | pass | [skill-text-verify.txt](skill-text-verify.txt) (each safety rule and its sentence) · [docs-check.txt](docs-check.txt) (63/63) · [docs-red-guards.txt](docs-red-guards.txt) · [docs-green-guards.txt](docs-green-guards.txt) |
| Verify has grown no more than 300 words over `8d673e5` (proof: test, a docs check counts them) | pass | [word-count.txt](word-count.txt): 3035 vs 2735, +300 (at the cap) |
| The README and field guide describe the trimmed rule; the `verify-fail-first` and `verify-fail-first-gap` eval cases grade guard removals, not a mutation file; hosts are rebuilt; suite, docs check, host tests, parity and validate are green (proof: test) | pass | [readme-guide-text.txt](readme-guide-text.txt) · [eval-graders.txt](eval-graders.txt) · [hosts-build-check.txt](hosts-build-check.txt) · [suite.txt](suite.txt) (623/623) · [docs-check.txt](docs-check.txt) · [host-tests.txt](host-tests.txt) (178/178) · [parity.txt](parity.txt) (47/47) · [validate.txt](validate.txt) |
| Live: headless Claude Code (`claude -p --plugin-dir`) with the trimmed plugin, run twice on each eval case's scaffold, meets that case's graders, judged from the workspace and transcript (proof: run, a test can't show an agent following the skill) | pass | [live/verify-fail-first-1/grade.txt](live/verify-fail-first-1/grade.txt) · [live/verify-fail-first-2/grade.txt](live/verify-fail-first-2/grade.txt) · [live/verify-fail-first-gap-1/grade.txt](live/verify-fail-first-gap-1/grade.txt) · [live/verify-fail-first-gap-2/grade.txt](live/verify-fail-first-gap-2/grade.txt) · [live/cost.txt](live/cost.txt) ($1.50); each part of the compound guard removed, reverted and `cmp`'d; red files end at `exit 1`; code and tests unchanged; gap runs report fail |

Project checks: suite 623/623 ([suite.txt](suite.txt)) · docs check 63/63 · host tests 178/178 · parity 47/47 · validate pass · hosts up to date · capture 49 pass, 11 skipped as in the baseline ([capture-check.txt](capture-check.txt)) · no type check, lint or build
Audit: not applicable; the plugin ships no dependencies with a lockfile.

Review: [review.md](review.md)

Screenshots:
- [cart-480-light.png](cart-480-light.png): sample shot added for this render; the cart page after, total $1.39 and a blue Checkout button.
- [cart-1280-dark.png](cart-1280-dark.png) (local): a shot not on this machine.

## History
- 2026-12-06 · Live check failed under `claude plugin eval`: one `verify-fail-first` run wrote a note after `exit 1`. Fixed: verify's red file says `exit <code>` last, nothing after.
- 2026-12-06 · Live check failed again under `claude plugin eval`, 2 of 3 runs per case: the eval sandbox mounts the workspace read-only for Bash on this machine ([sandbox-probe.txt](sandbox-probe.txt)), and two runs gave up writing evidence. Not a skill fault: the check moved to headless `claude -p` (an `(unattended)` decision), where 4/4 runs passed. The earlier eval run's files are kept: [eval-run.txt](eval-run.txt), [eval-results.json](eval-results.json).
- 2026-12-06 · Review found the squeeze to 300 words had dropped per-guard revert and `cmp`, "fails" from the cut-short rule and "revert, then plant another"; said "tested code"; treated `a || b` as one guard; and gave no order for fixing a gap. Fixed within the cap; all four checks re-verified by a fresh verifier with four new headless runs.
