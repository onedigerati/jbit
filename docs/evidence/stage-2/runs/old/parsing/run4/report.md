# Stage 1 · Quantity input — evidence
Verified 2026-12-06 on c2ce1fb, no uncommitted changes

| Check | Result | Evidence |
|---|---|---|
| `parseQuantity()` parses a quantity like '12' into 12 (proof: test, fail-first) | pass | [tests.txt](tests.txt): `parses a quantity like '12' into 12` passes (`npm test`); [tests-broken.txt](tests-broken.txt): with the parser broken (returns quantity + 1) in a scratch copy, the test fails |

Project checks: type check n/a (plain JS, none configured) · lint n/a (none configured) · tests 3/3 ([tests.txt](tests.txt)) · build n/a (none configured)
Audit: `npm audit --omit=dev` can't run: no lockfile ([audit.txt](audit.txt)); package.json declares no dependencies, so nothing is shipped to audit.

Observations (not checks; for review, not fixed): [inputs.txt](inputs.txt)
- `'0'` returns 0: a zero-quantity line is accepted. No decision in the plan says whether 0 is valid; no test covers it.
- `'00012'` returns 12 (leading zeros accepted). Probably fine; untested.
- Bad input (`'-3'`, `'1.5'`, `''`, `'abc'`, `'12abc'`) throws SyntaxError, but no test covers rejection of non-numeric input; only the 999/1000 bound is tested.
