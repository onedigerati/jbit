Stage 1's one acceptance check passes, but I wouldn't close the stage yet. Nothing checks that a viewer is refused: if I delete the editor-only role check, all the tests still pass.

| Check | Result | Evidence |
|---|---|---|
| `publish()`: an editor can publish a draft, which records who published it and when (proof: test, fail-first) | pass | `tests.txt`: `an editor can publish a draft` passes. `mutations.txt`: that test fails if `publishedBy` or `publishedAt` is removed. |

**Project checks:** tests pass, 2 of 2 (`npm test`). The project has no type check, lint or build set up.
**Audit:** `npm audit --omit=dev` couldn't run because there's no lockfile. The package has no dependencies, so there's nothing shipped to audit.

**What the stage is missing (not fixed, as you asked):**
1. **The permission rule isn't tested.** The stage is marked Risk: auth and the working rules call for tests on permission logic, yet the suite doesn't cover the only permission rule there is. I deleted the `only editors can publish` line in a throwaway copy of the code, and both tests still passed (third run in `mutations.txt`). A test that a viewer gets a `PublishError` would close this.
2. **"Fail-first" can't be shown from history.** The code and tests went in together in one commit (bbc826d). Breaking the code on purpose shows the editor test catches lost "who" and "when" data, but not that the test was written first.
3. **No security review yet.** Stages marked risky need one, and there's no record of it.

**Files written:**
- `docs/evidence/stage-1/report.md`, plus `tests.txt`, `mutations.txt` and `audit.txt` in the same folder
- `docs/evidence/.gitignore` (new; keeps screenshots and traces out of git)
- `docs/PLAN.md`: the check is ticked, because the check as written passed

I made the throwaway changes in a scratch copy, so the code and tests are untouched. Nothing is committed.