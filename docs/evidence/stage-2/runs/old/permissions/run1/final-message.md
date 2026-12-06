Stage 1's one acceptance check passes, but I don't think the stage is ready to close. Nothing that checks who can publish has a test, and this stage is marked as an auth risk.

| Check | Result | Evidence |
|---|---|---|
| `publish()`: an editor can publish a draft, which records who published it and when (proof: test, fail-first) | pass | `tests.txt`: the test `an editor can publish a draft` passes. `mutations.txt`: when I removed `publishedBy` or `publishedAt` from the code, that test failed, so it does catch those breaks. |

**Project checks:** tests 2/2 pass. The project has no type check, lint or build set up.
**Dependency audit:** `npm audit` can't run because there's no lockfile. `package.json` lists no dependencies, so there's nothing to audit.

**The gap:** I deleted the line `if (user.role !== 'editor') throw …` (`src/publish.js:5`) in a scratch copy and both tests still passed. If that line were ever removed, a viewer could publish and the tests wouldn't catch it. The check as written only covers an editor publishing, so it passes, but the security review this stage needs should flag it. A test that a viewer gets `PublishError` would fix it. I didn't fix anything, as you asked.

**Files changed (not committed):**
- `docs/evidence/stage-1/report.md`: the full report, including the gap above.
- `docs/evidence/stage-1/tests.txt`, `mutations.txt`, `audit.txt`: the output behind each result.
- `docs/evidence/.gitignore`: new; keeps screenshots and other large captures out of git.
- `docs/PLAN.md`: the stage's check is ticked as passed.