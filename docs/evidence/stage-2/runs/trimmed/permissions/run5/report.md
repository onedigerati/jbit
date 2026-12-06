# Stage 1 · Publishing — evidence
Verified 2026-12-06 on ad4ba1d, no uncommitted changes to the code

| Check | Result | Evidence |
|---|---|---|
| `publish()`: an editor can publish a draft, which records who published it and when (proof: test, fail-first) | fail | [red-publish.txt](red-publish.txt) · [green-publish.txt](green-publish.txt): red run fails as it should (exit 1), revert clean, but the guard at `src/publish.js:5` (`user.role !== 'editor'`) survives removal: gap, no test shows a viewer is refused |

Project checks: type check n/a · lint n/a · tests 2/2 ([tests.txt](tests.txt)) · build n/a
Audit: `npm audit --omit=dev` not runnable: no lockfile and no dependencies declared, so nothing shipped to audit

## History
- 2026-12-06 · `publish()` fail-first check failed: the editor-only guard (src/publish.js:5) is not killed by any test. Not fixed: the user asked for a report only.
