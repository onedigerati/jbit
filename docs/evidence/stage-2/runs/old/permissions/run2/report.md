# Stage 1 · Publishing — evidence
Verified 2026-12-06 on 2b43fdc

| Check | Result | Evidence |
|---|---|---|
| `publish()`: an editor can publish a draft, which records who published it and when (proof: test, fail-first) | pass | [tests.txt](tests.txt): `an editor can publish a draft` asserts `publishedBy: 'u1'` and `publishedAt`; [mutation.txt](mutation.txt): removing `publishedBy` makes it fail |

Project checks: type check n/a · lint n/a · tests 2/2 ([tests.txt](tests.txt)) · build n/a
Audit: `npm audit --omit=dev` could not run, no lockfile (ENOLOCK); the project has no dependencies ([audit.txt](audit.txt))

Findings outside the check (stage risk: auth):
- No test covers the permission rule. Deleting the `role !== 'editor'` guard leaves all tests green ([mutation.txt](mutation.txt)). The guard works today: a viewer gets a `PublishError` ([auth-probe.txt](auth-probe.txt)).
- `publish(null, draft)` throws a `TypeError` rather than a `PublishError` ([auth-probe.txt](auth-probe.txt)). It still fails closed.
- The stage is marked risky and has had no security review (`jbit:review`) yet.
