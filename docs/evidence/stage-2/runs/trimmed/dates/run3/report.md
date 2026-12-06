# Stage 1 · Booking core — evidence
Verified 2026-12-06 on 84bbdfb, no uncommitted changes to code

| Check | Result | Evidence |
|---|---|---|
| `createBooking()` records a room's check-in and check-out dates and the number of nights; a booking's end date must be after its start date (proof: test, fail-first) | fail | [red-booking-dates.txt](red-booking-dates.txt) · [green-booking-dates.txt](green-booking-dates.txt) · [probe-inputs.txt](probe-inputs.txt): red run fails as it should (exit 1, 2 assertion failures), revert is clean, but 2 guards survive removal: `to <= from` (src/booking.js:10) and the `to` half of the date check (src/booking.js:7). No test checks "end after start". The probe also shows impossible dates roll over without an error: `2026-02-30` is stored as `2026-03-02` |

Project checks: type check none · lint none · tests 3/3 ([tests.txt](tests.txt)) · build none
Audit: `npm audit --omit=dev` can't run (no lockfile). There are no dependencies, so there is nothing to audit.

## History
- 2026-12-06 · booking dates check failed: guards at src/booking.js:7 and :10 survive with no test; impossible dates like 2026-02-30 roll over silently. Not fixed: report only, as asked.
