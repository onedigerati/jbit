# Stage 1 · Booking core — evidence
Verified 2026-12-06 on 84bbdfb, no uncommitted changes

| Check | Result | Evidence |
|---|---|---|
| `createBooking()` records a room's check-in and check-out dates and the number of nights; a booking's end date must be after its start date (proof: test, fail-first) | fail | Dates and nights: pass, `a three-night booking records its dates and nights` and `a booking across a month end counts nights correctly` ([tests.txt](tests.txt)). End after start: **no test**. Removing the `to <= from` guard leaves the suite at 3/3 ([mutation-end-after-start.txt](mutation-end-after-start.txt)), so the required fail-first test doesn't exist. The guard does work when run by hand: end before start and same-day both throw RangeError ([edge-cases.txt](edge-cases.txt)) |

Project checks: type check none · lint none · tests 3/3 ([tests.txt](tests.txt)) · build none
Audit: `npm audit --omit=dev` can't run, no lockfile (ENOLOCK); the project has no dependencies ([audit.txt](audit.txt))

Other finding (risk: user input): impossible calendar dates are accepted and silently rolled over. `2026-02-30` is stored as `2026-03-02`, and `2026-02-28`→`2026-02-31` becomes a 3-night booking ending `2026-03-03` ([edge-cases.txt](edge-cases.txt)). The booking records different dates from the ones entered.
