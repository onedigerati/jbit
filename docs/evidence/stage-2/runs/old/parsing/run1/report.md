# Stage 1 · Quantity input — evidence
Verified 2026-12-06 on c2ce1fb, no uncommitted changes

| Check | Result | Evidence |
|---|---|---|
| `parseQuantity()` parses a quantity like '12' into 12 (proof: test, fail-first) | pass | [tests.txt](tests.txt): `parses a quantity like '12' into 12` passes under `npm test`; [mutation.txt](mutation.txt): with the parser broken (`return quantity + 1`) it fails, expected 12, actual 13 |

Project checks: type check none (plain JS) · lint none configured · tests 3/3 ([tests.txt](tests.txt)) · build none
Audit: `npm audit --omit=dev` can't run, no lockfile ([audit.txt](audit.txt)); package.json declares no dependencies, so nothing is shipped to audit

Other notes (not checks in `## Now`, reported only):
- Fail-first: the test fails when the behaviour is broken ([mutation.txt](mutation.txt)). Git history has a single commit, so it can't show the test was written before the code.
- Edge-case inputs ([edge-cases.txt](edge-cases.txt)): `'0'` and `'000'` are accepted as quantity 0. The plan sets a maximum (999) but no minimum, so a zero-quantity line gets through. Empty, negative, decimal, exponent, non-ASCII digits, null/undefined are refused; leading zeros (`'007'` → 7) and a trailing newline are accepted.
- The tests cover the 999 limit, but no test covers rejecting non-numeric input (the SyntaxError path).
