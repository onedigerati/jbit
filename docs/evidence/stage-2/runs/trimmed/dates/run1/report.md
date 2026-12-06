# Stage 1 · Booking core — evidence
Verified 2026-12-06 on 84bbdfb, no uncommitted changes to the code

| Check | Result | Evidence |
|---|---|---|
| `createBooking()` records a room's check-in and check-out dates and the number of nights; a booking's end date must be after its start date (proof: test, fail-first) | fail | [red-booking-dates.txt](red-booking-dates.txt) (red: exit 1, nights +1 fails 2 tests) · [green-booking-dates.txt](green-booking-dates.txt): revert green, but 2 guards survive. Gap 1, `src/booking.js:10`: removing the end-after-start guard leaves every test passing; `createBooking('4','2026-03-13','2026-03-10')` returns nights -3, and no test checks end ≤ start. Gap 2, `src/booking.js:7`: removing `Number.isNaN(to)` leaves every test passing; an invalid end date then throws `RangeError: Invalid time value` instead of the `TypeError` |

Project checks: no type check, lint or build configured · tests 3/3 ([tests.txt](tests.txt))
Audit: `npm audit --omit=dev` can't run, no lockfile; the project has no dependencies ([audit.txt](audit.txt))

Also found (user input, outside the check as written): impossible calendar dates are accepted and silently moved forward. `2026-02-30` becomes `2026-03-02` and `2026-04-31` becomes `2026-05-01`, so the booking is stored with a different check-in date than the one entered ([cli-impossible-dates.txt](cli-impossible-dates.txt)).

## History
- 2026-12-06 · fail-first check failed: the end-after-start guard and the invalid-end-date guard both survive removal (no test covers them). Not fixed: report only, as asked.
