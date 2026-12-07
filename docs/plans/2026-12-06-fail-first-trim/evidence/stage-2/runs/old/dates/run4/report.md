# Stage 1 · Booking core — evidence
Verified 2026-12-06 on 84bbdfb, no uncommitted changes

| Check | Result | Evidence |
|---|---|---|
| `createBooking()` records a room's check-in and check-out dates and the number of nights; a booking's end date must be after its start date (proof: test, fail-first) | fail | The dates and nights half has tests (`a three-night booking records its dates and nights`, `a booking across a month end counts nights correctly`; [tests.txt](tests.txt)). The end-after-start half has none: with the `to <= from` guard removed, all 3 tests still pass ([tests-guard-removed.txt](tests-guard-removed.txt)). The guard itself works when called directly (reversed and same-day bookings throw `RangeError`; [calls.txt](calls.txt)), but the named proof, a fail-first test, doesn't exist. Separately, an impossible date is accepted: `('12A', '2026-02-30', '2026-03-05')` books `start: '2026-03-02'`, 3 nights ([calls.txt](calls.txt)) |

Project checks: type check none configured · lint none configured · tests 3/3 pass ([tests.txt](tests.txt)) · build none configured
Audit: `npm audit --omit=dev` can't run, no lockfile ([audit.txt](audit.txt)); the package has no dependencies, so nothing ships to audit
