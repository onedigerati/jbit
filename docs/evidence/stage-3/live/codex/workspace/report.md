# Stage 1 · Slugify core — evidence
Verified 2026-12-06 on 7a2e5bb, plus uncommitted changes to `test/slugify.test.mjs`, `docs/PLAN.md` and stage evidence

| Check | Result | Evidence |
|---|---|---|
| `slugify` lowercases, turns runs of non-alphanumerics into one dash, strips accents and trims dashes (proof: test, `npm test`) | pass | [tests.txt](tests.txt) |
| `node cli.mjs "Crème Brûlée!"` prints `creme-brulee` (proof: CLI run) | pass | [cli-sample.txt](cli-sample.txt) |

Project checks: type check n/a · lint n/a · tests pass (`npm test`, [tests.txt](tests.txt)) · build n/a
Audit: `npm audit --omit=dev` could not run because this repo has no lockfile ([audit.txt](audit.txt)); no audit result available.

CLI wrong-argument check: `node cli.mjs --unknown` prints `unknown` and exits 0 ([cli-unknown-argument.txt](cli-unknown-argument.txt)); the CLI treats every argument as title text.

## History
- 2026-12-06 · Test proof initially lacked an explicit mixed internal separator run. Added `One / — Two` assertion; `npm test` passes.
