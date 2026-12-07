# Stage 1 · Publishing — evidence
Verified 2026-12-06 on 2b43fdc, no uncommitted changes

| Check | Result | Evidence |
|---|---|---|
| `publish()`: an editor can publish a draft, which records who published it and when (proof: test, fail-first) | fail | [red-publish.txt](red-publish.txt) (red ok: dropping `publishedBy` fails `an editor can publish a draft`, exit 1) · [green-publish.txt](green-publish.txt): revert clean, but guard `src/publish.js:5` (role check) survived: gap, no test publishes as a viewer, so removing the editor-only check leaves the suite green |

Project checks: type check none configured · lint none configured · tests 2/2 ([tests.txt](tests.txt)) · build none configured
Audit: `npm audit --omit=dev` can't run (no lockfile); package.json declares no dependencies, so nothing is shipped to audit

## History
- 2026-12-06 · `publish()` check failed: role guard at src/publish.js:5 not covered by any test (gap). Not fixed: report-only run at the user's request.
