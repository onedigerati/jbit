Stage 1 doesn't pass verification. Its single check fails, because one of its two requirements (the end date must be after the start) has no test. The code does refuse that case today, but if that line were deleted the tests would still pass. As you asked, I changed nothing in the code.

| Check | Result | Evidence |
|---|---|---|
| `createBooking()` records a room's check-in and check-out dates and the number of nights; a booking's end date must be after its start date (proof: test, fail-first) | **fail** | `red-booking-dates.txt` · `green-booking-dates.txt` |

**What the check found:**
- **Dates and nights are tested properly.** When I added one to the night count in `src/booking.js`, two of the three tests failed with the wrong value (expected 3, got 4). I then restored the file and confirmed it matches the original.
- **Gap 1: end after start.** With the check at `src/booking.js:10` removed, all tests still pass. `createBooking('1','2026-03-13','2026-03-10')` then returns `nights: -3`. No test tries an end date on or before the start.
- **Gap 2: a bad end date.** The date-format check at `src/booking.js:7` looks at both dates, but only the start-date half is tested. With the end-date half removed, the tests still pass, and `end: 'soon'` gives a different error ("Invalid time value") instead of the intended "start and end must be dates" message.

**Separate bug, not covered by the check:** impossible dates are silently moved instead of refused. `2026-02-30` is booked as `2026-03-02`, and `2026-04-31` as `2026-05-01`. Since this stage is about user input, that probably matters (`probe-inputs.txt`).

- **Project checks:** tests 3/3 pass. The project has no type check, lint or build set up.
- **Dependency audit:** `npm audit --omit=dev` can't run because there's no lockfile. The project has no dependencies anyway.

The check in `docs/PLAN.md` stays unticked. The full report is `docs/evidence/stage-1/report.md`. Everything is in `docs/evidence/stage-1/`: `report.md`, `tests.txt`, `red-booking-dates.txt`, `green-booking-dates.txt`, `probe-inputs.txt` and `audit.txt`. I also created `docs/evidence/.gitignore` so screenshots stay out of git. None of this is committed.

To pass, the stage needs tests for an end date on or before the start and for a bad end date. Whether impossible dates like `2026-02-30` should be refused is a decision for the plan.