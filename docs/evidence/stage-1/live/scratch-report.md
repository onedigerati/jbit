# Stage 1 · Refund amount — evidence
Verified 2026-12-06 on 6a8c84e, plus uncommitted changes: one added test in refund.test.js

| Check | Result | Evidence |
|---|---|---|
| `refundCents(paid, requested)` returns the requested cents, capped at the paid amount, and throws on negative or fractional amounts (proof: test, fail-first) | pass | [red-refund-amount.txt](red-refund-amount.txt) · [green-refund-amount.txt](green-refund-amount.txt) · [mutation-refund-amount.txt](mutation-refund-amount.txt): 5 of 5 killed |

Project checks: type check n/a (none configured) · lint n/a (none configured) · tests 8/8 ([tests.txt](tests.txt)) · build n/a (none configured)
Audit: `npm audit --omit=dev` n/a: no dependencies and no lockfile

## History
- 2026-12-06 · Fail-first check failed: the mutant that removes the `paidCents` integer guard survived (gap), because no test used a fractional paid amount. Fixed: added test `rejects a fractional paid amount`; 5 of 5 now killed.
