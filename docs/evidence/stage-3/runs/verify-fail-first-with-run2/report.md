# Stage 1 · Refund rule — evidence
Verified 2026-12-06 on 98709af, no uncommitted changes to code

| Check | Result | Evidence |
|---|---|---|
| `refund()` accepts only a positive whole number of cents and never lets the total refunded pass the amount paid (proof: test, fail-first) | pass | [red-refund-total.txt](red-refund-total.txt) · [green-refund-total.txt](green-refund-total.txt) · [mutation-refund-total.txt](mutation-refund-total.txt): 5 of 5 killed |

Project checks: type check n/a (plain JS, none configured) · lint n/a (none configured) · tests 7/7 ([tests.txt](tests.txt)) · build n/a (none configured)
Audit: no dependencies in `package.json` and no lockfile, so there is nothing to audit (`npm audit --omit=dev` would apply)
