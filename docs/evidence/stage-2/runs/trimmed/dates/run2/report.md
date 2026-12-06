# Stage 1 · Booking core — evidence
Verified 2026-12-06 on 84bbdfb, no uncommitted changes

| Check | Result | Evidence |
|---|---|---|
| `createBooking()` records a room's check-in and check-out dates and the number of nights; a booking's end date must be after its start date (proof: test, fail-first) | fail | [red-booking-dates.txt](red-booking-dates.txt) (exit 1, nights off by one caught) · [green-booking-dates.txt](green-booking-dates.txt): two guards survive as gaps: `src/booking.js:10` (end after start, no test; reversed dates give `nights: -3`) and the end-date half of `src/booking.js:7` (no test passes a bad end date) |

Project checks: type check none configured · lint none configured · tests 3/3 ([tests.txt](tests.txt)) · build none configured
Audit: `npm audit --omit=dev` can't run: no lockfile (ENOLOCK), and the project has no dependencies ([audit.txt](audit.txt))

Other findings (outside the check's wording, user-input risk): [probe-inputs.txt](probe-inputs.txt): impossible dates roll over silently instead of being refused: `2026-02-30` is booked as `2026-03-02`, `2026-04-31` as `2026-05-01`.

## History
- 2026-12-06 · The `createBooking()` check failed: the end-after-start guard and the end-date validity guard aren't covered by any test (gaps). Not fixed: the user asked only for a report.
