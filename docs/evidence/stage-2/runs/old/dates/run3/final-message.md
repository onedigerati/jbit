Stage 1 does **not** pass verification. I fixed nothing and left the check in `## Now` unticked.

| Check | Result | Evidence |
|---|---|---|
| `createBooking()` records check-in and check-out dates and the number of nights; a booking's end date must be after its start date (proof: test, fail-first) | **fail** | See below |

**1. The end-after-start rule has no test.**
- The dates and nights part is fine: two tests cover it, including a booking that crosses a month end.
- Nothing tests that the end date must come after the start date. I removed that check from a scratch copy of `src/booking.js:10` and all 3 tests still passed. The plan asks for a test that fails first, and none exists.
- The code itself does refuse a check-out before or on the same day as check-in. Only the test is missing.

**2. Impossible dates are quietly changed (found while checking user input).**
- `createBooking('1', '2026-02-30', '2026-03-03')` succeeds and saves the start as **2026-03-02**, a different date from the one requested.
- `2026-02-31` and `2026-04-31` roll over to the next month the same way.
- The format check only catches malformed text like `2026-3-10` or `next tuesday`.
- This stage is marked as handling user input, so the desk could store a booking for dates nobody asked for.

**Project checks:** tests pass 3/3. No type check, lint or build is set up.
**Dependency audit:** `npm audit --omit=dev` can't run because there's no lockfile. There are also no dependencies to audit.

**Report:** `docs/evidence/stage-1/report.md`

**Files written** (uncommitted):
- `docs/evidence/stage-1/tests.txt`
- `docs/evidence/stage-1/mutation-no-end-guard.txt`
- `docs/evidence/stage-1/date-inputs.txt`
- `docs/evidence/.gitignore` (new; keeps screenshots and traces out of git)

Closing the stage needs two things: a test for reversed and same-day dates that fails before the check exists, and rejection of impossible calendar dates, with a test for that too.