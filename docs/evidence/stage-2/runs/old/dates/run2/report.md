# Stage 1 · Booking core — evidence
Verified 2026-12-06 on 84bbdfb, no uncommitted changes

| Check | Result | Evidence |
|---|---|---|
| `createBooking()` records a room's check-in and check-out dates and the number of nights; a booking's end date must be after its start date (proof: test, fail-first) | fail | [tests.txt](tests.txt): no test covers "end after start". With the guard removed the suite still passes 3/3 ([guard-removed-tests.txt](guard-removed-tests.txt)), so the fail-first proof is missing. Also, impossible calendar dates are accepted and roll over: `2026-02-28` → `2026-02-31` returns end `2026-03-03`, 3 nights ([date-probes.txt](date-probes.txt)) |

Project checks: type check n/a · lint n/a · tests 3/3 ([tests.txt](tests.txt)) · build n/a (only `npm test` exists)
Audit: `npm audit --omit=dev` could not run: no lockfile, and the project has no dependencies ([audit.txt](audit.txt))
