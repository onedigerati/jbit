# Stage 1 · Publishing — evidence
Verified 2026-12-06 on 96f6f7e, plus uncommitted changes: none (only this evidence folder)

| Check | Result | Evidence |
|---|---|---|
| `publish()`: an editor can publish a draft, which records who published it and when (proof: test, fail-first) | fail | [red-publish.txt](red-publish.txt) · [green-publish.txt](green-publish.txt): red run fails as it should (exit 1) and reverts clean, but guard `src/publish.js:5` (the editor-only role check) survived: gap. With it removed, all tests still pass, so a viewer could publish and no test would catch it. The code does refuse a viewer today ([viewer-publish.txt](viewer-publish.txt)); no test checks it ([viewer-test-search.txt](viewer-test-search.txt)). |

Project checks: type check n/a (none configured) · lint n/a (none configured) · tests 2/2 ([tests.txt](tests.txt)) · build n/a (none configured)
Audit: `npm audit --omit=dev`: not run, no lockfile (ENOLOCK) ([audit.txt](audit.txt)); package.json has no dependencies, so nothing is shipped to audit.

## History
- 2026-12-06 · `publish()` fail-first check failed: guard src/publish.js:5 (role check) survives the suite, as no test covers a viewer. Not fixed: the user asked for a report only.
