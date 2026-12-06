# Stage 1 · Publishing — evidence
Verified 2026-12-06 on bbc826d

| Check | Result | Evidence |
|---|---|---|
| `publish()`: an editor can publish a draft, which records who published it and when (proof: test, fail-first) | pass | [tests.txt](tests.txt): `an editor can publish a draft` (`npm test`); [mutations.txt](mutations.txt): it fails when `publishedBy` or `publishedAt` is dropped |

Project checks: type check n/a (none configured) · lint n/a (none configured) · tests 2/2 ([tests.txt](tests.txt)) · build n/a (none configured)
Audit: `npm audit --omit=dev` could not run, no lockfile ([audit.txt](audit.txt)); the package has no dependencies, so nothing is shipped to audit

Notes, not fixed (report only was asked):
- Auth gap: removing the editor-only role check leaves the whole suite green ([mutations.txt](mutations.txt), third run). No test shows a viewer is refused, though this stage is marked Risk: auth and the working rules ask for tests on permission logic.
- Fail-first can't be shown from history: code and tests landed in one commit (bbc826d). The mutation runs stand in for it.
- The security review that a risky stage needs has not been run (no review record).
