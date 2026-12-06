# Stage 1 · Booking core — evidence
Verified 2026-12-06 on 84bbdfb, no uncommitted changes to code

| Check | Result | Evidence |
|---|---|---|
| `createBooking()` records a room's check-in and check-out dates and the number of nights; a booking's end date must be after its start date (proof: test, fail-first) | fail | [red-booking-dates.txt](red-booking-dates.txt) · [green-booking-dates.txt](green-booking-dates.txt) · [probe-inputs.txt](probe-inputs.txt): red run fails as it should (exit 1), revert is clean, but 2 guards survive (gaps). Removing `to <= from` (src/booking.js:10) leaves the suite green; with it removed, a same-day booking gets 0 nights and a reversed one gets -3. No test covers the "end after start" rule. Removing the check on `end` (src/booking.js:7) also leaves the suite green |

Project checks: type check n/a (plain JS, none configured) · lint n/a (none configured) · tests 3/3 pass ([tests.txt](tests.txt)) · build n/a
Audit: `npm audit --omit=dev` can't run without a lockfile (ENOLOCK). The package has no dependencies, so nothing ships to audit.

Also found (outside the check, user-input risk): impossible calendar dates roll over to the next month instead of being refused ([probe-inputs.txt](probe-inputs.txt)). `('12A','2026-02-28','2026-02-31')` books through **2026-03-03** (3 nights), and `('12A','2026-02-30','2026-03-02')` fails with a misleading "must end after it starts".

## History
- 2026-12-06 · fail-first check failed: guards at src/booking.js:10 and :7 survive with no test to catch them. Not fixed (report-only run).
