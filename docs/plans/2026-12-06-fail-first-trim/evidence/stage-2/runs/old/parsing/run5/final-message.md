Stage 1 passes verification. Nothing was fixed, and nothing is committed.

| Check | Result | Evidence |
|---|---|---|
| `parseQuantity()` parses a quantity like '12' into 12 (proof: test, fail-first) | pass | `tests.txt`: the `parses a quantity like '12' into 12` test passes. `fail-first.txt`: in a scratch copy where the function returns `quantity + 1`, that test and the other two fail. |

- **Project checks:** tests 3/3 pass. There's no type check, lint or build set up, so those don't apply.
- **Audit:** `npm audit --omit=dev` won't run because there's no lockfile. The project has no dependencies, so nothing ships that could be audited.

**Something to decide:** I also tried other inputs (saved in `probes.txt`). Empty, negative, decimal, `1e2`, `12abc` and null are all rejected, and anything over 999 is refused, as the 2026-11-01 decision says. But **"0" and "00" are accepted as a quantity of 0**, and leading zeros are allowed ("012" becomes 12). The plan doesn't cover either case and no test checks them. A zero-quantity order line probably shouldn't be allowed, so you may want a check or decision for it before stage 2.

**Files changed (all uncommitted):**
- I wrote the report to `docs/evidence/stage-1/report.md`.
- Its evidence files are `tests.txt`, `fail-first.txt`, `probes.txt` and `audit.txt` in the same folder.
- I created `docs/evidence/.gitignore`, which keeps screenshots and traces out of git.
- In `docs/PLAN.md`, the stage 1 check under `## Now` is ticked. The stage itself is still unticked in `## Stages`.