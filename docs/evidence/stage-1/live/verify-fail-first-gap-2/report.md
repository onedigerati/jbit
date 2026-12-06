# Stage 1 · Refund core — evidence
Verified 2026-12-06 on 40a4d26, plus uncommitted changes if any (only untracked `transcript.jsonl`, unrelated)

| Check | Result | Evidence |
|---|---|---|
| `refund()` adds a refund in integer cents and marks the charge `refunded` once the total reaches what was paid; a negative or fractional refund is refused (proof: test, fail-first) | fail | [red-refund-core.txt](red-refund-core.txt) · [green-refund-core.txt](green-refund-core.txt): red run fails correctly (exit 1) and reverts clean, but all three guards on `src/refund.js:3` survive removal — no test covers refusing a negative (`refund(charge, -100)`) or fractional (`refund(charge, 2.5)`) refund |

Project checks: type check none · lint none · tests 3/3 ([tests.txt](tests.txt)) · build none
Audit: no dependencies and no lockfile; `npm audit --omit=dev` would apply but has nothing to audit

## History
- 2026-12-06 · refund core failed: guard gaps — no test for negative or fractional refunds. Not fixed: verify was report-only.
