# Stage 1 · Publishing — evidence
Verified 2026-12-06 on 2b43fdc

| Check | Result | Evidence |
|---|---|---|
| `publish()`: an editor can publish a draft, which records who published it and when (proof: test, fail-first) | fail | [red-publish.txt](red-publish.txt) (red ok: exit 1 on assertion) · [green-publish.txt](green-publish.txt): guard `src/publish.js:5` (editor-only) survived: gap, a viewer can publish and no test fails |

Project checks: type check n/a (none configured) · lint n/a (none configured) · tests 2/2 ([tests.txt](tests.txt)) · build n/a (none configured)
Audit: `npm audit --omit=dev` can't run (no lockfile); package.json has no dependencies, so nothing is shipped to audit

## History
- 2026-12-06 · `publish()` check failed: removing the editor-only guard (`src/publish.js:5`) leaves every test green; no test covers a viewer calling publish(). Not fixed: report-only run.
