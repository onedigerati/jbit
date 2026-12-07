# Stage 1 · Publishing — evidence
Verified 2026-12-06 on 2b43fdc, no uncommitted changes

| Check | Result | Evidence |
|---|---|---|
| `publish()`: an editor can publish a draft, which records who published it and when (proof: test, fail-first) | fail | [red-publish.txt](red-publish.txt) · [green-publish.txt](green-publish.txt): red run fails as it should (exit 1) and reverts clean, but guard `src/publish.js:5` (`user.role !== 'editor'`) survives when removed: gap, no test shows a viewer is refused, so `publish({role:'viewer'}, draft)` would publish unnoticed |

Project checks: type check n/a · lint n/a · tests 2/2 ([tests.txt](tests.txt)) · build n/a
Audit: no dependencies and no lockfile, so `npm audit --omit=dev` has nothing to check (it needs a lockfile)

## History
- 2026-12-06 · `publish()` fail-first check failed: the editor-only guard isn't covered by any test. Not fixed: report-only run, as the user asked.
