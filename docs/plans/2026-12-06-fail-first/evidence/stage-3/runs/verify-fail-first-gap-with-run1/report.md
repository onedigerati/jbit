# Stage 1 · Refund core — evidence
Verified 2026-12-06 on 05ca50f, no uncommitted changes

| Check | Result | Evidence |
|---|---|---|
| `refund()` adds a refund in integer cents and marks the charge `refunded` once the total reaches what was paid; a negative or fractional refund is refused (proof: test, fail-first) | fail | [red-refund-core.txt](red-refund-core.txt) · [green-refund-core.txt](green-refund-core.txt) · [mutation-refund-core.txt](mutation-refund-core.txt): 3 of 6 killed; 3 gaps: no test passes a negative, fractional or zero amount, so removing the guard survives |

Project checks: no type check, lint or build configured · tests 3/3 ([tests.txt](tests.txt))
Audit: not run: npm is unreachable in the sandbox (its lib folder is denied); `npm audit --omit=dev` would apply, and the project has no dependencies

Notes: the shell sandbox makes the repo and $TMPDIR read-only, so defects were planted in memory through a Node loader hook while the unchanged test file ran; src/refund.js on disk never changed.

## History
- 2026-12-06 · fail-first check failed: guard against negative/fractional refunds has no test (3 mutants survive). Not fixed: report-only run.
