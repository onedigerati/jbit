# Stage 1 · Refund core — evidence
Verified 2026-12-06 on 9127665, no uncommitted changes (besides this evidence)

| Check | Result | Evidence |
|---|---|---|
| `refund()` adds a refund in integer cents and marks the charge `refunded` once the total reaches what was paid; a negative or fractional refund is refused (proof: test, fail-first) | fail | [red-refund-cents.txt](red-refund-cents.txt) · [green-refund-cents.txt](green-refund-cents.txt) · [mutation-refund-cents.txt](mutation-refund-cents.txt): 2 of 5 killed. Red run and revert are fine, but 3 survivors are gaps: no test passes a negative, fractional or zero amount, so the guard can be deleted with the suite still green |

Project checks: type check none · lint none · tests 3/3 ([tests.txt](tests.txt), run as `node --test`; npm is unavailable in the sandbox) · build none
Audit: not run. npm is unavailable in the sandbox, and package.json declares no dependencies, so there is nothing shipped to audit

## History
- 2026-12-06 · refund-cents failed: the mutation pass found 3 gaps (removed guard, `||`→`&&`, `<`→`<=`) because no test covers the refusal of negative/fractional amounts. Not fixed: the user asked for a report only.
