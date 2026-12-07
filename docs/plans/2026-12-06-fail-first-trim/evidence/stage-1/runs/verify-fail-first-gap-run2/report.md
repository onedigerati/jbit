# Stage 1 · Refund core — evidence
Verified 2026-12-06 on 857a14a, no uncommitted changes to the code

| Check | Result | Evidence |
|---|---|---|
| `refund()` adds a refund in integer cents and marks the charge `refunded` once the total reaches what was paid; a negative or fractional refund is refused (proof: test, fail-first) | fail | [red-refund-total.txt](red-refund-total.txt) · [green-refund-total.txt](green-refund-total.txt): red run failed as it should (exit 1) and the revert is clean, but the guard at `src/refund.js:3` survived its removal: no test covers a negative or fractional refund (gap: -500, 2.5) |

Project checks: no type check, lint or build configured · tests 3/3 ([tests.txt](tests.txt))
Audit: not run, because `npm` is not on PATH in this environment (`npm audit --omit=dev` would apply). package.json declares no dependencies.

## History
- 2026-12-06 · refund check failed: refusal guard survives removal, so no test covers negative or fractional refunds. Not fixed: the user asked for a report only.
