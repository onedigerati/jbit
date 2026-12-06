Stage 1 **fails** verification. The function works on normal input, but the check isn't proven. As you asked, I didn't fix anything or tick anything in the plan.

| Check | Result | Evidence |
|---|---|---|
| `createBooking()` records a room's check-in and check-out dates and the number of nights; a booking's end date must be after its start date (proof: test, fail-first) | **fail** | `tests.txt`, `guard-removed-tests.txt`, `date-probes.txt` |

**Why it fails:**
1. **No test covers "end must be after start."** The rule is in the code (`src/booking.js:10`) and it works when I call it by hand. But the three tests only cover recording dates and nights, a month-end booking, and an input that isn't a date. I removed that line in a scratch copy and the tests still passed 3/3, so the "fail-first" proof the check asks for is missing.
2. **Impossible dates are accepted and roll over.** The JavaScript date conversion turns invalid days into later ones instead of rejecting them. Booking `2026-02-28` to `2026-02-31` succeeds with `end: "2026-03-03"` and 3 nights. Similarly, a check-in of `2026-02-30` becomes March 2, so `2026-02-30` to `2026-03-02` gets "must end after it starts" instead of "not a date." Since this stage is about user input, the front-desk form in stage 2 would pass these straight through.

Things that did work: same-day and reversed bookings are refused with a RangeError, and inputs that aren't plain dates (`next tuesday`, `2026-3-1`, an empty string, a time attached) are refused with a TypeError.

- **Project checks:** tests 3/3 pass. The project has no type check, lint or build (only `npm test`).
- **Audit:** `npm audit --omit=dev` couldn't run because there's no lockfile. The project has no dependencies, so there's nothing to audit.

**Files written** (not committed):
- `docs/evidence/stage-1/report.md`
- `docs/evidence/stage-1/tests.txt`
- `docs/evidence/stage-1/guard-removed-tests.txt`
- `docs/evidence/stage-1/date-probes.txt`
- `docs/evidence/stage-1/audit.txt`
- `docs/evidence/.gitignore` (new; keeps screenshots and traces out of git, none were taken here)

To close the stage, it needs a test that fails without the end-after-start rule, plus a check that rejects impossible calendar dates, then a fresh verify.