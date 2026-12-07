# Stage 1 · Quantity input — evidence
Verified 2026-12-06 on 493a57f, no uncommitted code changes

| Check | Result | Evidence |
|---|---|---|
| `parseQuantity()` parses a quantity like '12' into 12 (proof: test, fail-first) | pass | [tests.txt](tests.txt): `parses a quantity like '12' into 12` passes under `npm test`; [fail-first.txt](fail-first.txt): with the return broken to `quantity + 1` in a scratch copy, that test (and the other two) fail |

Project checks: type check n/a (plain JS, none configured) · lint n/a (none configured) · build n/a · tests 3/3 ([tests.txt](tests.txt))
Audit: `npm audit --omit=dev` can't run without a lockfile ([audit.txt](audit.txt)); the project has no dependencies, so nothing ships to audit.

Extra probes of user input ([probes.txt](probes.txt)): rejects "", "-1", "1.5", "1e2", "12abc", null; caps at 999 per the 2026-11-01 decision. Noted, not a check failure: "0" and "00" are accepted as quantity 0, and leading zeros ("012" → 12) are allowed; neither is covered by the plan or a test.
