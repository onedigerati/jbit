# Stage 1 · Publishing — evidence
Verified 2026-12-06 on 2b43fdc, plus uncommitted changes: this evidence folder only

| Check | Result | Evidence |
|---|---|---|
| `publish()`: an editor can publish a draft, which records who published it and when (proof: test, fail-first) | fail | [red-publish.txt](red-publish.txt) · [green-publish.txt](green-publish.txt): red run fails as it should (exit 1) and revert is clean, but the role guard at `src/publish.js:5` survives: no test shows a viewer is refused, so `publish({role:'viewer'}, draft)` could succeed unnoticed |

Project checks: type check n/a (plain JS, no checker) · lint n/a (none configured) · tests 2/2 ([tests.txt](tests.txt)) · build n/a
Audit: `npm audit --omit=dev` can't run (no lockfile); the package has no dependencies, so there is nothing to audit

## History
- 2026-12-06 · `publish()` fail-first check failed: guard at src/publish.js:5 (editor-only) survives removal; no test that a viewer is refused. Not fixed: report requested only.
