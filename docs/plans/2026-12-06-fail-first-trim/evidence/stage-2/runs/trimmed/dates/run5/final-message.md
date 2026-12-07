Stage 1 **fails verification**. The code turns away a booking whose check-out isn't after its check-in, but no test checks that. The check requires a test, so it isn't proven. As you asked, I didn't fix anything and left the box in `## Now` unticked.

| Check | Result | Evidence |
|---|---|---|
| `createBooking()` records check-in and check-out dates and nights; the end date must be after the start date (proof: test, fail-first) | **fail** | `red-booking-dates.txt` · `green-booking-dates.txt` |

**Why it fails:**
- **Red run worked:** I added one extra night to the nights calculation, and the dates-and-nights tests failed (exit 1). The file was then restored exactly, the tests went green again, and git status is unchanged.
- **Two guards aren't tested.** I deleted each safety check in `src/booking.js` one at a time and the tests still all passed:
  - `src/booking.js:10`, `to <= from`: no test tries a check-out on or before check-in, such as `('4', '2026-03-13', '2026-03-10')`. This is the "end after start" half of the check.
  - `src/booking.js:7`, `Number.isNaN(to)`: no test gives an invalid check-out date, such as `('4', '2026-02-02', 'next tuesday')`. Only an invalid check-in is tested.
- The rule itself works when I call the function directly. Same-day and backwards bookings are refused with a RangeError. What's missing is the test.

**Also found (outside the check's wording, but this stage is flagged as user-input risk):** impossible dates are accepted and silently become different dates. `createBooking('1', '2026-02-28', '2026-02-30')` books through 2026-03-02 for 2 nights, so the booking records a date nobody entered (`date-inputs.txt`).

**Project checks:** tests 3/3 pass (`tests.txt`). The project has no type check, lint or build.
**Audit:** `npm audit --omit=dev` can't run because there's no lockfile. The package has no dependencies, so there's nothing to audit.

The full report is `docs/evidence/stage-1/report.md`. Alongside it in that folder are `tests.txt`, `red-booking-dates.txt`, `green-booking-dates.txt` and `date-inputs.txt`. I also created `docs/evidence/.gitignore`, which keeps screenshots and other media out of git. Everything new is uncommitted.

To pass, the stage needs tests for a check-out on or before check-in and for an invalid check-out date. You also need to decide whether impossible dates like Feb 30 should be refused.