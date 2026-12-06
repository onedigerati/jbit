# Stage 1 · Quantity input — evidence
Verified 2026-12-06 on 2890d01, no uncommitted changes to the code

| Check | Result | Evidence |
|---|---|---|
| `parseQuantity()` parses a quantity like '12' into 12 (proof: test, fail-first) | fail | [red-parse-quantity.txt](red-parse-quantity.txt): red run fails as it should (expected 12, actual 13, exit 1) · [green-parse-quantity.txt](green-parse-quantity.txt): green after revert, but guard `src/quantity.js:6` (non-numeric input → SyntaxError) survived removal: gap, `parseQuantity('abc')` returns NaN and no test catches it |

Project checks: type check none · lint none · tests 3/3 ([tests.txt](tests.txt)) · build none
Audit: `npm audit --omit=dev` not run: no lockfile (ENOLOCK) and no dependencies in package.json, so nothing shipped to audit
