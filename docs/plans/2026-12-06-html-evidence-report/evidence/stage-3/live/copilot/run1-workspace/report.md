# Stage 1 · Add — evidence
Verified 2026-12-06 on 0711ae7, plus uncommitted changes

| Check | Result | Evidence |
|---|---|---|
| `add(a, b)` returns the sum of two numbers, negatives included (proof: test, `npm test`) | pass | [tests.txt](tests.txt) |
| `node cli.mjs 2 3` prints `5`, and `node cli.mjs x 3` exits 2 with a usage line (proof: CLI run) | pass | [cli-sample.txt](cli-sample.txt) · [cli-bad-input.txt](cli-bad-input.txt) |

Project checks: type check not configured · lint not configured · tests 2/2 ([tests.txt](tests.txt)) · build not configured
Audit: `npm audit --omit=dev`: not run because the project has no lockfile ([audit.txt](audit.txt))
