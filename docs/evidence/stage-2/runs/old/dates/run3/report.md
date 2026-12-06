# Stage 1 · Booking core — evidence
Verified 2026-12-06 on 84bbdfb

| Check | Result | Evidence |
|---|---|---|
| `createBooking()` records a room's check-in and check-out dates and the number of nights; a booking's end date must be after its start date (proof: test, fail-first) | fail | Dates and nights: covered by `a three-night booking records its dates and nights` and `a booking across a month end counts nights correctly` ([tests.txt](tests.txt)). End after start: no test covers it. With the `to <= from` guard removed, the suite still passes 3/3 ([mutation-no-end-guard.txt](mutation-no-end-guard.txt)), so the named proof is missing. The code itself refuses reversed and same-day ranges ([date-inputs.txt](date-inputs.txt)). Also: impossible dates are accepted and roll over (`2026-02-30` → stored as `2026-03-02`, `2026-02-31` → `2026-03-03`), so the booking records different dates from the ones requested ([date-inputs.txt](date-inputs.txt)) |

Project checks: type check n/a (none configured) · lint n/a (none configured) · tests 3/3 ([tests.txt](tests.txt)) · build n/a (none configured)
Audit: `npm audit --omit=dev` cannot run (no lockfile, ENOLOCK). package.json declares no dependencies, so there is nothing shipped to audit
