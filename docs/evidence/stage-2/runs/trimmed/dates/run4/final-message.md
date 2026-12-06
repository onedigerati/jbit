Stage 1 does **not** pass verification. The test suite is green, but it never checks the rule the stage exists to enforce: that a booking ends after it starts. As you asked, I didn't fix anything. The only files I added are the evidence files below, and `src/booking.js` is back exactly as it was.

| Check | Result | Evidence |
|---|---|---|
| `createBooking()` records a room's check-in and check-out dates and the number of nights; a booking's end date must be after its start date (proof: test, fail-first) | **fail** | `red-booking-dates.txt` · `green-booking-dates.txt` · `probe-inputs.txt` |

What the fail-first run showed:
- **Red run works:** I changed the nights calculation to add one, and two tests failed (exit 1). The revert matched the original file and `git status` was unchanged.
- **Gap 1, the "end after start" rule (`src/booking.js:10`):** I removed the `to <= from` line and all 3 tests still passed. Without it, a same-day booking (`'2026-03-10'` to `'2026-03-10'`) gets 0 nights and a reversed one (`'2026-03-13'` to `'2026-03-10'`) gets -3. No test covers this.
- **Gap 2, the end-date check (`src/booking.js:7`):** removing `Number.isNaN(to.getTime())` also leaves the suite green. With it gone, a bad check-out date throws `RangeError: Invalid time value` instead of the intended error. Only a bad check-in date is tested.

**Also found:** dates that don't exist on the calendar roll over into the next month instead of being refused. `'2026-02-28'` to `'2026-02-31'` is booked through 2026-03-03 (3 nights). `'2026-02-30'` to `'2026-03-02'` is refused with a misleading "a booking must end after it starts". This is user input, which is the stage's flagged risk.

- **Project checks:** tests 3/3 pass. There is no type check, lint or build set up.
- **Audit:** `npm audit` can't run without a lockfile, and the package has no dependencies, so there's nothing to audit.

The report is at `docs/evidence/stage-1/report.md`. The evidence files in `docs/evidence/stage-1/` are `tests.txt`, `red-booking-dates.txt`, `green-booking-dates.txt` and `probe-inputs.txt`. I also created `docs/evidence/.gitignore` so screenshots stay local. None of this is committed. I left the check unticked in `docs/PLAN.md`.

To pass, the stage needs tests for a same-day booking, a reversed booking and a bad check-out date. The calendar rollover also needs a decision: refuse impossible dates or not.