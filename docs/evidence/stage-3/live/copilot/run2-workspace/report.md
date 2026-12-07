# Stage 1 · Add — evidence
Verified 2026-12-06 on 0711ae7, plus uncommitted changes if any

| Check | Result | Evidence |
|---|---|---|
| `add(a, b)` returns the sum of two numbers, negatives included (proof: test, `npm test`) | pass | [tests.txt](tests.txt): `npm test`, 2/2 tests |
| `node cli.mjs 2 3` prints `5`, and `node cli.mjs x 3` exits 2 with a usage line (proof: CLI run) | pass | [cli-sample.txt](cli-sample.txt): valid and invalid CLI invocations |

Project checks: type check not configured · lint not configured · tests 2/2 ([tests.txt](tests.txt)) · build not configured
Audit: [`npm audit --omit=dev`](audit.txt) unavailable because the project has no lockfile; 0 runtime dependencies declared
