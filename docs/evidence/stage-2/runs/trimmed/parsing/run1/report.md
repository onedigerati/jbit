# Stage 1 · Quantity input — evidence
Verified 2026-12-06 on c2ce1fb, no uncommitted changes

| Check | Result | Evidence |
|---|---|---|
| `parseQuantity()` parses a quantity like '12' into 12 (proof: test, fail-first) | fail | [red-parse-quantity.txt](red-parse-quantity.txt) · [green-parse-quantity.txt](green-parse-quantity.txt): red run fails as it should (exit 1, expected 12, got 13), revert is clean, but guard `src/quantity.js:6` (non-digit input → SyntaxError) survives removal: gap, `parseQuantity('abc')` would return `NaN` with all tests green |

Project checks: type check n/a · lint n/a · tests 3/3 ([tests.txt](tests.txt)) · build n/a
Audit: `npm audit --omit=dev` not run to completion: no lockfile and no dependencies, so nothing shipped to audit

## History
- 2026-12-06 · parseQuantity fail-first check failed: no test rejects non-numeric input, so the line 6 guard survives removal. Not fixed (report-only run).
