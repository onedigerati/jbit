# Stage 1 · Publishing — evidence
Verified 2026-12-06 on 96f6f7e, no uncommitted changes

| Check | Result | Evidence |
|---|---|---|
| `publish()`: an editor can publish a draft, which records who published it and when (proof: test, fail-first) | fail | [red-publish.txt](red-publish.txt) · [green-publish.txt](green-publish.txt): red fails as it should (exit 1, `deepStrictEqual` on `publishedBy`), revert is clean, but guard `src/publish.js:5` (`user.role !== 'editor'`) survived: gap, no test has a viewer try to publish a draft, so removing the role check leaves the suite green |

Project checks: type check none configured · lint none configured · tests 2/2 ([tests.txt](tests.txt)) · build none configured
Audit: `npm audit --omit=dev` didn't run (ENOLOCK: no lockfile). The package has no dependencies, so nothing ships that could be audited.

## History
- 2026-12-06 · `publish()` check failed: the role guard at src/publish.js:5 survives its removal, so no test covers a viewer publishing. Not fixed: the user asked for a report only.
