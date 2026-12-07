# Stage 1 · Publishing — evidence
Verified 2026-12-06 on 2b43fdc, no uncommitted code changes

| Check | Result | Evidence |
|---|---|---|
| `publish()`: an editor can publish a draft, which records who published it and when (proof: test, fail-first) | pass | [tests.txt](tests.txt): `an editor can publish a draft` passes; [mutations.txt](mutations.txt): dropping `publishedBy` or `publishedAt` makes it fail |

Project checks: type check n/a (plain JS, none configured) · lint n/a (none configured) · tests 2/2 ([tests.txt](tests.txt)) · build n/a (none configured)
Audit: `npm audit --omit=dev` can't run (no lockfile); package.json declares no dependencies, so nothing is shipped to audit ([audit.txt](audit.txt))

Finding (not fixed, report only): the stage is marked Risk: auth, but no test covers the role check. Deleting the `user.role !== 'editor'` line from `src/publish.js` leaves the suite at 2/2 green ([mutations.txt](mutations.txt)): a viewer publishing would go unnoticed. The check as written only covers the editor path; the auth guard is untested.
