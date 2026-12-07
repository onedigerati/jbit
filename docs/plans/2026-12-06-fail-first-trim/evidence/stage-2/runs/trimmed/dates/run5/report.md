# Stage 1 · Booking core — evidence
Verified 2026-12-06 on a790589, no uncommitted code changes

| Check | Result | Evidence |
|---|---|---|
| `createBooking()` records a room's check-in and check-out dates and the number of nights; a booking's end date must be after its start date (proof: test, fail-first) | fail | [red-booking-dates.txt](red-booking-dates.txt) · [green-booking-dates.txt](green-booking-dates.txt): red run exits 1 and reverts clean, but two guards survive: `to <= from` (src/booking.js:10, no test books end on/before start) and `Number.isNaN(to)` (src/booking.js:7, no test gives a bad end date) |

Project checks: type check none · lint none · tests 3/3 ([tests.txt](tests.txt)) · build none
Audit: `npm audit --omit=dev` can't run (no lockfile); the package has no dependencies, so nothing to audit

Also observed (not part of the check's wording, user-input risk): impossible dates roll over silently, e.g. `createBooking('1', '2026-02-28', '2026-02-30')` books to 2026-03-02, 2 nights ([date-inputs.txt](date-inputs.txt)).

## History
- 2026-12-06 · end-after-start check failed: no test kills the `to <= from` or `isNaN(to)` guards. Not fixed: report-only run.
