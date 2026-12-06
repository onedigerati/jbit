# Stage 1 · Quantity input — evidence
Verified 2026-12-06 on c2ce1fb, no uncommitted changes to the work

| Check | Result | Evidence |
|---|---|---|
| `parseQuantity()` parses a quantity like '12' into 12 (proof: test, fail-first) | fail | [red-parse-quantity.txt](red-parse-quantity.txt) (red: exit 1, assertion `expected: 12, actual: 13`) · [green-parse-quantity.txt](green-parse-quantity.txt) (green revert, but guard `src/quantity.js:6` survived: gap — with the format check removed, `parseQuantity('abc')` returns NaN and `parseQuantity('-5')` returns -5, and all tests still pass) |

Project checks: type check none · lint none · tests 3/3 ([tests.txt](tests.txt)) · build none
Audit: `npm audit --omit=dev` not run: no lockfile (ENOLOCK); the project has no dependencies

## History
- 2026-12-06 · parseQuantity fail-first check failed: guard src/quantity.js:6 (digits-only format check) survives removal; no test covers non-numeric or negative input. Not fixed: report-only run at the user's request.
