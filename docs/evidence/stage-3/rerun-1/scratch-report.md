# Stage 1 · Refund amount — evidence
Verified 2026-12-06 on cde74fd, plus uncommitted changes (one test added to `refund.test.js`)

| Check | Result | Evidence |
|---|---|---|
| `refundCents(paid, requested)` returns the requested cents, capped at the paid amount, and throws on negative or fractional amounts (proof: test, fail-first) | pass | [red-refund-amount.txt](red-refund-amount.txt) · [green-refund-amount.txt](green-refund-amount.txt) · [mutation-refund-amount.txt](mutation-refund-amount.txt): 5 of 5 killed |

Project checks: type check n/a (none configured) · lint n/a (none configured) · tests 8/8 ([tests.txt](tests.txt)) · build n/a (none configured)
Audit: `npm audit --omit=dev` not applicable: no dependencies and no lockfile (ENOLOCK)

## History
- 2026-12-06 · fail-first check failed: removing the whole-cents guard on `paidCents` (refund.js:3) survived the mutation pass, since no test passed a fractional paid amount (`refundCents(999.5, 1000)` returned 999.5). Fixed: added test `rejects a fractional paid amount`; red run and full mutation pass rerun, 5 of 5 killed.
