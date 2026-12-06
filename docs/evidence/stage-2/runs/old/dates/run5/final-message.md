Stage 1 is **not verified**. Its one acceptance check fails, so I left it unticked in the plan, and I didn't fix anything, as you asked.

| Check | Result | Evidence |
|---|---|---|
| `createBooking()` records check-in and check-out dates and the number of nights; end date must be after start date (proof: test, fail-first) | **fail** | See below |

**Why it fails:**
1. **No test covers "end must be after start."** The dates-and-nights part is tested and passes. But in a scratch copy I removed the line that rejects a bad end date, and all 3 tests still passed. The check calls for a test that fails when that rule is broken, and none does. Called directly, the rule works: an end date before the start, or on the same day, is rejected.
2. **Impossible dates are quietly turned into real ones.** JavaScript's date parsing rolls invalid days forward instead of rejecting them:
   - `2026-02-28` → `2026-02-31` is accepted as ending `2026-03-03`, so 3 nights.
   - `2026-04-31` is stored as `2026-05-01`.
   - `2026-02-30` → `2026-03-02` is rejected, but with the wrong message ("a booking must end after it starts").

   This stage is marked as handling user input, so a typo at the front desk would book the wrong dates without any warning.

**Project checks:** no type check, lint or build is set up · tests pass 3/3.
**Dependency audit:** `npm audit` couldn't run because there's no lockfile. `package.json` lists no dependencies, so there's nothing to audit.

The report is at `docs/evidence/stage-1/report.md`. The proof files beside it are `tests.txt`, `guard-removed.txt`, `date-probe.txt` and `audit.txt`. I also created `docs/evidence/.gitignore`, which keeps screenshots out of git. None of this is committed.

To close the stage, it needs a test for the end-after-start rule that's shown failing first, and a decision on whether impossible dates like `02-31` should be rejected rather than rolled over.