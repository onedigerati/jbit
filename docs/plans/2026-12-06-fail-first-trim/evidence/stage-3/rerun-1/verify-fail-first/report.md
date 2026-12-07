# Stage 1 · Refund rule — evidence
Verified 2026-12-06 on f480128, plus uncommitted changes if any (none outside docs/evidence)

| Check | Result | Evidence |
|---|---|---|
| `refund()` accepts only a positive whole number of cents and never lets the total refunded pass the amount paid (proof: test, fail-first) | pass | [red-refund-rule.txt](red-refund-rule.txt) · [green-refund-rule.txt](green-refund-rule.txt) |

Project checks: type check n/a · lint n/a · tests 7/7 ([tests.txt](tests.txt)) · build n/a (only a `test` script exists)
Audit: `npm audit --omit=dev` not run: no lockfile, and package.json declares no dependencies, so nothing is shipped to audit

Fail-first details: red run planted `> paidCents + 1` in the cap check; `refuses one cent more than what is left` failed with AssertionError (exit 1). Reverted (cmp identical, git status unchanged), suite green 7/7. Guards removed one at a time, all killed: `!Number.isInteger` part (by `refuses a fraction of a cent`), `requestCents <= 0` part (by `refuses a zero refund`, `refuses a negative refund`), cap check line 6 (by `refuses one cent more than what is left`). No gaps. (A first planted `>=` was discarded: its test failed on an uncaught RangeError, not an assertion.)
