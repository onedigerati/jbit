# Stage 1 · Refund rule — evidence
Verified 2026-12-06 on 35ab9b2, no uncommitted changes to the code

| Check | Result | Evidence |
|---|---|---|
| `refund()` accepts only a positive whole number of cents and never lets the total refunded pass the amount paid (proof: test, fail-first) | pass | [red-refund-rule.txt](red-refund-rule.txt) · [green-refund-rule.txt](green-refund-rule.txt) |

Project checks: type check none · lint none · tests 7/7 ([tests.txt](tests.txt)) · build none (package.json defines only `test`)
Audit: `npm audit --omit=dev` can't run without a lockfile ([audit.txt](audit.txt)); package.json declares no dependencies, so there is nothing to audit

Fail-first: red run planted `> paidCents + 1` in the cap; `refuses one cent more than what is left` failed with AssertionError, exit 1. Reverted (cmp match, git status unchanged), 7/7 green. Guards removed one at a time: `!Number.isInteger` (killed by the fraction test), `requestCents <= 0` (killed by the zero and negative tests), the whole input `if` (killed), and the cap `if` (killed by the one-cent-over test). No gaps.
