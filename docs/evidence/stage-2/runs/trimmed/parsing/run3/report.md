# Stage 1 · Quantity input — evidence
Verified 2026-12-06 on c2ce1fb, no uncommitted changes

| Check | Result | Evidence |
|---|---|---|
| `parseQuantity()` parses a quantity like '12' into 12 (proof: test, fail-first) | fail | [red-parse-quantity.txt](red-parse-quantity.txt) · [green-parse-quantity.txt](green-parse-quantity.txt): red run fails as it should (exit 1, expected 12, got 13) and the revert is clean, but the guard at `src/quantity.js:6` survived. Removing the non-numeric check leaves all 3 tests passing, so `parseQuantity('abc')` would return NaN (and '-5' → -5, '1.5' → 1.5, '' → 0) with no test failing. |

Project checks: no type check, lint or build configured · tests 3/3 ([tests.txt](tests.txt))
Audit: `npm audit --omit=dev` needs a lockfile (ENOLOCK); package.json declares no dependencies, so nothing shipped to audit

## History
- 2026-12-06 · `parseQuantity()` fail-first check failed: guard gap at src/quantity.js:6, no test covers rejected input. Not fixed (report-only run).
