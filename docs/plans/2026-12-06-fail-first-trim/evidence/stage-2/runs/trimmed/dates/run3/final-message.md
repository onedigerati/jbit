Stage 1 fails verification. The suite passes and the code mostly does the right thing, but the end-after-start rule has no test behind it, and impossible dates get stored as different dates without any error. You asked for a report only, so I haven't fixed anything and haven't ticked the check in `docs/PLAN.md`.

| Check | Result | Evidence |
|---|---|---|
| `createBooking()` records check-in/check-out dates and nights; end date must be after start (proof: test, fail-first) | **fail** | `red-booking-dates.txt` · `green-booking-dates.txt` · `probe-inputs.txt` |

**Project checks:** tests 3/3 pass. The project has no type check, lint or build to run.
**Audit:** `npm audit` can't run because there's no lockfile, but the project has no dependencies, so there's nothing to audit.

**Why it fails:**
- **The test-breaking step worked.** When I deliberately broke the night count, 2 tests failed on their assertions. I then restored the file and confirmed it's identical to the original, and the working tree is clean.
- **Two guards have no test.** I removed each check in the code one at a time, and the tests stayed green both times:
  - `src/booking.js:10`, the `to <= from` check. No test books an end date that's before or equal to the start date. The code itself is correct (it throws a `RangeError`), but the plan's rule isn't proven by any test.
  - `src/booking.js:7`, the half of the date check that looks at the end date. No test passes an invalid end date.
- **Impossible dates are accepted and changed.** `createBooking('4', '2026-02-27', '2026-02-30')` returns `end: '2026-03-02'`. JavaScript rolls the date over to the next month instead of rejecting it, so the booking records a different date from the one entered. Since this stage is marked risky for user input, that's a real defect, not just a missing test.

**Suggested fixes, not applied:**
- Add tests for an end date equal to the start, an end date before the start, and an invalid end date.
- Reject a date when converting it back doesn't give the same text as the input, and add a test for that.

**Evidence written** (all new and uncommitted) in `docs/evidence/stage-1/`:
- `report.md`
- `tests.txt`
- `red-booking-dates.txt`
- `green-booking-dates.txt`
- `probe-inputs.txt`
- `docs/evidence/.gitignore` (new; keeps screenshots and traces out of git)