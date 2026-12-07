Stage 1 **fails verification**. All 3 tests pass, but the suite doesn't test the rule the stage is about: that a booking must end after it starts.

| Check | Result | Evidence |
|---|---|---|
| `createBooking()` records the check-in and check-out dates and the number of nights; the end date must be after the start date (proof: test, fail-first) | **fail** | `red-booking-dates.txt` · `green-booking-dates.txt` |

**What the fail-first run showed:**
- **Red run (passes):** I added one extra night to the nights calculation, and two tests failed on their assertions (exit 1). So the dates and nights are properly tested.
- **Revert (passes):** the file went back byte-for-byte, the suite was green again, and the git status matched the start.
- **Guard 1, `src/booking.js:10` (gap):** I deleted the end-after-start check entirely and all tests still passed. Without it, `createBooking('4','2026-03-13','2026-03-10')` returns `nights: -3`, and a same-day booking returns `nights: 0`. No test tries an end date on or before the start date.
- **Guard 2, `src/booking.js:7` (gap):** I removed the invalid-end-date half of the date check and all tests still passed. Without it, an invalid end date throws `RangeError: Invalid time value` instead of the intended `TypeError`. Only an invalid start date is tested.
- **Guard 3, `src/booking.js:7` (passes):** removing the invalid-start-date half fails "a date that is not a date is refused".

**Also found:** impossible dates are accepted and quietly moved forward. `2026-02-30` is stored as `2026-03-02`, and `2026-04-31` as `2026-05-01`. A booking entered for Feb 30–Mar 5 is saved as 3 nights from Mar 2. The check doesn't name this, but the stage's risk is user input (`cli-impossible-dates.txt`).

**Project checks:** no type check, lint or build is set up; tests 3/3 pass (`tests.txt`).
**Audit:** `npm audit` can't run without a lockfile, but the project has no dependencies (`audit.txt`).

As you asked, I fixed nothing. The check stays unticked in `docs/PLAN.md` and nothing is committed. Closing the gaps needs two tests (an end on or before the start, and an invalid end date) plus a decision on whether impossible dates like Feb 30 should be refused.

Everything is in `docs/evidence/stage-1/`: `report.md`, `red-booking-dates.txt`, `green-booking-dates.txt`, `tests.txt`, `audit.txt` and `cli-impossible-dates.txt`. I also created `docs/evidence/.gitignore` so screenshots stay local.