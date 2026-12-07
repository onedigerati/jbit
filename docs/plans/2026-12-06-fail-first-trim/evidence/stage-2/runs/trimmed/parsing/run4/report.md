# Stage 1 · Quantity input — evidence
Verified 2026-12-06 on c2ce1fb, no uncommitted changes

| Check | Result | Evidence |
|---|---|---|
| `parseQuantity()` parses a quantity like '12' into 12 (proof: test, fail-first) | fail | [red-parse-quantity.txt](red-parse-quantity.txt) · [green-parse-quantity.txt](green-parse-quantity.txt): red exit 1 (expected 12, actual 13), clean revert, guard `src/quantity.js:8` killed, but guard `src/quantity.js:6` survived (gap: with it removed, `'abc'` → NaN, `'-3'` → -3, `'1.5'` → 1.5, `''` → 0, and all 3 tests still pass) |

Project checks: type check n/a · lint n/a · tests 3/3 ([tests.txt](tests.txt)) · build n/a
Audit: `npm audit --omit=dev` couldn't run, no lockfile (ENOLOCK) ([audit.txt](audit.txt)); package.json declares no dependencies

## History
- 2026-12-06 · fail-first check failed: no test rejects non-numeric input, so the digits-only guard at `src/quantity.js:6` can be removed without any test failing. Left unfixed because a report-only run was requested.
