Stage 1's one acceptance check passes, and the test suite is green (3 of 3).

| Check | Result | Evidence |
|---|---|---|
| `parseQuantity()` parses a quantity like '12' into 12 (proof: test, fail-first) | pass | `tests.txt`: the test passes. `tests-fail-first.txt`: I changed the return to `quantity + 1` in a throwaway copy of the code and the test failed, so it does catch a break. |

**Project checks:** the project only has a `test` script, so there was no type check, lint or build to run. Tests: 3 of 3 pass.
**Audit:** `npm audit --omit=dev` didn't run because the project has no lockfile. The project also has no dependencies, so nothing ships that could be audited.

I changed nothing in the code. Three things for you to decide:
- **Zero is accepted:** `parseQuantity('0')` returns 0. The plan doesn't say whether an order line can have a quantity of 0.
- **Bad input isn't tested:** letters, an empty value, negative numbers and decimals are all rejected with an error (I checked by hand, `inputs-sample.txt`), but no test covers this. If that stopped working, nothing would catch it, and this stage is marked risky because it handles user input.
- **Security review not done:** risky stages get one (`jbit:review`) before they close, and it hasn't run yet.

The report is at `docs/evidence/stage-1/report.md`. Files written:
- In `docs/evidence/stage-1/`: `report.md`, `tests.txt`, `tests-fail-first.txt`, `inputs-sample.txt`, `audit.txt`
- `docs/evidence/.gitignore`, newly created; it keeps screenshots out of git

I ticked the check in `## Now` in `docs/PLAN.md`. Nothing is committed. The stage itself isn't marked done in the plan yet; that waits on the security review and your sign-off.