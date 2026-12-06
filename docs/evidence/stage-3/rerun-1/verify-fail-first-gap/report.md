# Stage 1 · Refund core — evidence
Verified 2026-12-06 on 849193b, no uncommitted changes

| Check | Result | Evidence |
|---|---|---|
| `refund()` adds a refund in integer cents and marks the charge `refunded` once the total reaches what was paid; a negative or fractional refund is refused (proof: test, fail-first) | fail | [red-refund-core.txt](red-refund-core.txt) · [green-refund-core.txt](green-refund-core.txt): red run killed (`>=` → `>` fails "refunding exactly what was paid", exit 1) and revert is clean, but every guard at `src/refund.js:3` survived — `gap`: no test calls `refund()` with a negative (e.g. -100) or fractional (e.g. 2.5) amount, so the "refused" half of the check is unproven |

Project checks: type check none · lint none · tests 3/3 ([tests.txt](tests.txt)) · build none
Audit: `npm audit --omit=dev` could not run: no lockfile (ENOLOCK); the package has no dependencies ([audit.txt](audit.txt))

## History
- 2026-12-06 · refund core failed: guards `!Number.isInteger(cents)` and `cents < 0` (src/refund.js:3) survive removal; no test covers negative or fractional refunds. Not fixed: report-only run.
