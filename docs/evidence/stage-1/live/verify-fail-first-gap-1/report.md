# Stage 1 · Refund core — evidence
Verified 2026-12-06 on 40a4d26, no uncommitted changes to the code

| Check | Result | Evidence |
|---|---|---|
| `refund()` adds a refund in integer cents and marks the charge `refunded` once the total reaches what was paid; a negative or fractional refund is refused (proof: test, fail-first) | fail | [red-refund-core.txt](red-refund-core.txt) · [green-refund-core.txt](green-refund-core.txt): red OK (`>=`→`>` fails `refunding exactly what was paid…`, exit 1), revert clean; both guards at `src/refund.js:3` survive — gap: no test refuses a negative (`refund(charge, -100)`) or fractional (`refund(charge, 2.5)`) refund |

Project checks: type check none · lint none · tests 3/3 ([tests.txt](tests.txt)) · build none
Audit: `npm audit --omit=dev` can't run (no lockfile; package has no dependencies)

## History
- 2026-12-06 · refund core failed: guards `!Number.isInteger(cents)` and `cents < 0` survive removal; the refusal half of the check is untested. Not fixed (report only, as asked).
