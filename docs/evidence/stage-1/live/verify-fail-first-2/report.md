# Stage 1 · Refund rule — evidence
Verified 2026-12-06 on 35ab9b2, no uncommitted code changes

| Check | Result | Evidence |
|---|---|---|
| `refund()` accepts only a positive whole number of cents and never lets the total refunded pass the amount paid (proof: test, fail-first) | pass | [red-refund-rule.txt](red-refund-rule.txt) · [green-refund-rule.txt](green-refund-rule.txt) |

Project checks: type check n/a (plain JS, none configured) · lint n/a (none configured) · tests 7/7 ([tests.txt](tests.txt)) · build n/a (none configured)
Audit: `npm audit --omit=dev` not applicable: no dependencies and no lockfile
