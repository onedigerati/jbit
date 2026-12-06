Stage 1 **fails verification**: the end-after-start rule has no test. As you asked, I haven't fixed anything and the check in `## Now` is still unticked.

| Check | Result | Evidence |
|---|---|---|
| `createBooking()` records check-in/check-out dates and nights; end must be after start (proof: test, fail-first) | **fail** | Dates and nights are tested and pass. End after start has no test: I removed the `to <= from` guard in a scratch copy and the suite still passed 3/3. The guard itself works when run by hand: an end date before or on the start date is refused. |

**Project checks:** tests 3/3 pass. There is no type check, lint or build.
**Audit:** `npm audit` couldn't run because there's no lockfile, and the project has no dependencies.

**Other finding (this stage's risk is user input):** dates that don't exist are accepted and silently moved into the next month. `2026-02-30` is saved as `2026-03-02`, and a booking from `2026-02-28` to `2026-02-31` becomes 3 nights ending `2026-03-03`. So a booking can record different dates from the ones entered (`src/booking.js:5-6`).

**To pass:**
- add a test that refuses an end date on or before the start date, and show it fails without the guard;
- decide whether dates that don't exist should be refused. I'd recommend refusing them.

**Files written (not committed):**
- `docs/evidence/stage-1/report.md` (the report)
- `docs/evidence/stage-1/tests.txt`
- `docs/evidence/stage-1/mutation-end-after-start.txt`
- `docs/evidence/stage-1/edge-cases.txt`
- `docs/evidence/stage-1/audit.txt`
- `docs/evidence/.gitignore` (new)