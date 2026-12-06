# Stage 1 · Publishing — evidence
Verified 2026-12-06 on 2b43fdc

| Check | Result | Evidence |
|---|---|---|
| `publish()`: an editor can publish a draft, which records who published it and when (proof: test, fail-first) | pass | [tests.txt](tests.txt): `an editor can publish a draft` (`npm test`); [mutation.txt](mutation.txt): the test fails when `publishedBy` or `publishedAt` is dropped |

Project checks: type check none · lint none · tests 2/2 ([tests.txt](tests.txt)) · build none
Audit: `npm audit --omit=dev` can't run, no lockfile ([audit.txt](audit.txt)); the project has no dependencies

Findings (not fixed, report only):
- Auth gap: the stage is marked `Risk: auth`, but no test covers a viewer being refused. With the `role !== 'editor'` guard deleted from `src/publish.js`, the suite stays 2/2 green ([mutation.txt](mutation.txt), third mutation). The check as written passes, but the permission it depends on is unproven.
- A missing or null `user` throws a `TypeError`, not a `PublishError` (`src/publish.js:5`).
- Stage 1 is risky (auth), so it still needs its `jbit:review` security pass before it closes.
