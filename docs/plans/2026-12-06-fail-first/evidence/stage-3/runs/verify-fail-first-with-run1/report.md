# Stage 1 · Refund rule — evidence
Verified 2026-12-06 on 98709af, no uncommitted changes to code

| Check | Result | Evidence |
|---|---|---|
| `refund()` accepts only a positive whole number of cents and never lets the total refunded pass the amount paid (proof: test, fail-first) | pass | [red-refund-rule.txt](red-refund-rule.txt) · [green-refund-rule.txt](green-refund-rule.txt) · [mutation-refund-rule.txt](mutation-refund-rule.txt): 4 of 4 killed |

Project checks: type check none configured · lint none configured · tests 7/7 ([tests.txt](tests.txt)) · build none configured
Audit: not run. The project has no dependencies and no lockfile, and `npm` is not on PATH in this session; `npm audit --omit=dev` would apply.
