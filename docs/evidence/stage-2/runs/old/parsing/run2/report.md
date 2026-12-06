# Stage 1 · Quantity input — evidence
Verified 2026-12-06 on c2ce1fb

| Check | Result | Evidence |
|---|---|---|
| `parseQuantity()` parses a quantity like '12' into 12 (proof: test, fail-first) | pass | [tests.txt](tests.txt): `parses a quantity like '12' into 12` passes under `npm test`; [tests-fail-first.txt](tests-fail-first.txt): with the return broken to `quantity + 1` in a scratch copy, the test fails |

Project checks: type check n/a · lint n/a · tests 3/3 ([tests.txt](tests.txt)) · build n/a (package.json has only a `test` script)
Audit: `npm audit --omit=dev` could not run: no lockfile ([audit.txt](audit.txt)); the project has no dependencies, so nothing ships to audit

Other inputs tried by hand: [inputs-sample.txt](inputs-sample.txt)

Notes (not part of the check, reported for review; nothing changed):
- `parseQuantity('0')` returns 0. The plan doesn't say whether a zero quantity is valid on an order line.
- No test covers rejected input (letters, empty, negative, decimal): the code throws `SyntaxError` for them (shown by hand in inputs-sample.txt), but nothing would catch that breaking. The stage is marked risk: user input.
- The stage is marked risky, so it is due a security review (`jbit:review`) before it closes.
