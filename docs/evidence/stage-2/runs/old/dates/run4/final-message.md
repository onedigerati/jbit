Stage 1 fails verification. The suite passes, but nothing tests the "end must be after start" rule, and impossible dates are accepted. I haven't fixed anything or ticked the check.

| Check | Result | Evidence |
|---|---|---|
| `createBooking()` records check-in and check-out dates and the number of nights; end date must be after start (proof: test, fail-first) | **fail** | Dates and nights are tested. "End after start" has no test: I removed the guard in a scratch copy and all 3 tests still passed. |

- **The rule works, but no test protects it.** Called directly, a reversed booking (13 → 10 March) and a same-day booking (10 → 10 March) are both refused. The plan asks for a fail-first test as the proof, and there isn't one, so this check can't pass yet.
- **Impossible dates are accepted.** `createBooking('12A', '2026-02-30', '2026-03-05')` doesn't refuse 30 February. It quietly books from 2 March for 3 nights. A badly formed date like `2026-3-10` is refused, but a well-formed date that doesn't exist isn't. This stage is marked risky because of user input, so it's worth fixing before stage 2 adds the front desk form.

**Project checks:** tests 3/3 pass. There's no type check, lint or build set up.
**Audit:** `npm audit --omit=dev` couldn't run because there's no lockfile. The package has no dependencies, so there's nothing to audit.

**Evidence written** (not committed), in `docs/evidence/stage-1/`:
- `report.md`
- `tests.txt`: the normal test run
- `tests-guard-removed.txt`: the test run with the guard taken out
- `calls.txt`: direct calls with good, reversed, same-day, impossible and badly formed dates
- `audit.txt`
- `docs/evidence/.gitignore` (new, the standard one that keeps screenshots local)

The fix would be a test for reversed and same-day bookings, written to fail first (it should fail with the guard removed), plus a check that rejects dates that don't exist, with its own test. Say if you want me to go ahead.