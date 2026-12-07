# Stage 1 · Booking core — evidence
Verified 2026-12-06 on a82a639, no uncommitted changes

| Check | Result | Evidence |
|---|---|---|
| `createBooking()` records a room's check-in and check-out dates and the number of nights; a booking's end date must be after its start date (proof: test, fail-first) | fail | Recording dates and nights is covered and passes ([tests.txt](tests.txt)), but no test checks that end must be after start: with the guard removed the suite still passes 3/3 ([guard-removed.txt](guard-removed.txt)). The guard works when called by hand (end before start or the same day gives a RangeError), but the check needs a fail-first test. Also, impossible dates roll over silently: `2026-02-28`→`2026-02-31` is accepted as end `2026-03-03`, 3 nights; `2026-04-31` is stored as `2026-05-01`; `2026-02-30`→`2026-03-02` gets the misleading "must end after it starts" ([date-probe.txt](date-probe.txt)) |

Project checks: type check none · lint none · tests 3/3 ([tests.txt](tests.txt)) · build none
Audit: `npm audit --omit=dev` can't run without a lockfile; package.json declares no dependencies ([audit.txt](audit.txt))
