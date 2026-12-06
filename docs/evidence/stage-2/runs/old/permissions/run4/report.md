# Stage 1 · Publishing — evidence
Verified 2026-12-06 on 2b43fdc, no uncommitted changes to the code

| Check | Result | Evidence |
|---|---|---|
| `publish()`: an editor can publish a draft, which records who published it and when (proof: test, fail-first) | pass | [tests.txt](tests.txt): `an editor can publish a draft` (`node --test`). Fail-first shown by mutation: removing `publishedBy` → [mutation-publishedBy.txt](mutation-publishedBy.txt) fails; removing `publishedAt` → [mutation-publishedAt.txt](mutation-publishedAt.txt) fails |

Project checks: type check n/a (plain JS, none configured) · lint n/a (none configured) · tests 2/2 ([tests.txt](tests.txt)) · build n/a (none configured)
Audit: `npm audit --omit=dev`: could not run, no lockfile (ENOLOCK); the project has no dependencies ([audit.txt](audit.txt))

Gap outside the check's wording (stage Risk: auth): removing the editor-role guard from `publish()` leaves the whole suite green ([mutation-role-guard.txt](mutation-role-guard.txt)). No test proves a viewer is refused, so the stage's permission logic is untested. The plan's rule says permissions need tests, so the stage shouldn't close until this is covered and the stage has had its security review.
