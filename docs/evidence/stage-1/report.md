# Stage 1 · Check-change gate — evidence

Verified 2026-12-11 on `0bb0409` plus the stage's uncommitted changes, by a fresh verifier that built nothing (second run, after review fix round 1). Review: [review.md](review.md).

| Check | Result | Evidence |
|---|---|---|
| A commit that closes stage n is refused when a check first seen in its `## Now` has been reworded or removed and no dated line under `## Decisions` quotes the first-seen text. The denial names the check and gives the decision line to fill in. (proof: test, fail-first) | pass | [tests.txt](tests.txt): `closing a stage whose first-seen check was reworded…` and `a removed first-seen check is refused as removed` pass. Fail-first: [red-prerun-denial-removed.txt](red-prerun-denial-removed.txt) (10 new failures with the pre-run denial removed) |
| The same close is allowed once a dated `## Decisions` line quotes the first-seen text, with case, markdown and spacing ignored. Ticking, reordering or adding checks needs no line. (proof: test) | pass | [tests.txt](tests.txt): `the same close passes once a dated decision quotes…`, `ticking, reordering and adding checks…`, `a decision logs a check only by quoting it…`, `comments, fenced code, future dates…`. Red: [red-checkkey-unnormalised.txt](red-checkkey-unnormalised.txt), [red-quote-anywhere.txt](red-quote-anywhere.txt). Probes R1, R2, R4, R5 in [probes.txt](probes.txt) |
| The first-seen record survives the session's later looks and resets on a new Goal. A subagent's view never writes it. A session that never saw the stage compares against the stage's checks in `## Now` at HEAD. (proof: test) | pass | [tests.txt](tests.txt): `the first-seen record survives later looks…`, `a new Goal resets…`, `a subagent's look never writes…`, `a session that never saw the stage compares against…HEAD…`, `a Goal changed and changed back…`. Red: [red-goal-record-not-restored.txt](red-goal-record-not-restored.txt). Probes R3, R3b in [probes.txt](probes.txt) |
| A close found only after its command ran (the post-run gate) is flagged in the same way. (proof: test) | pass | [tests.txt](tests.txt): `a close found only after the run whose checks were reworded…is flagged to reopen…` and `…passes when its commit logs the reworded check`. Red: [red-postrun-gate-removed.txt](red-postrun-gate-removed.txt) |
| The suite is green apart from the Baseline failure. (proof: test) | pass | [tests.txt](tests.txt): 649 pass, 1 fail, the Baseline's `long pathological lines parse in well under 100 ms` (131 ms) |

Project checks: tests 649/650, the one failure the Baseline timing test ([tests.txt](tests.txt)) · docs check 67/67 ([docs-check.txt](docs-check.txt)) · validate pass ([validate.txt](validate.txt)) · no type check, lint or build step beyond these · no `package.json`, so no dependency audit.

Review findings fixed in round 1 and probed here: a ~974-character check is logged by its printed line; a zero-width character no longer breaks the match; a Goal toggle no longer launders a reword; an unquoted mention doesn't log a check; quoting only the new text doesn't log the old.

Still allowed by the (pm) rule: the old text only has to sit inside a quoted segment, so a decision quoting "make sure the tests pass before shipping" logs the check "tests pass" (probe R4b).
