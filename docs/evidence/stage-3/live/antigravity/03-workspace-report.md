# Stage 1 · Slugify — evidence
Verified 2026-12-06 on f38d214

| Check | Result | Evidence |
|---|---|---|
| `slugify('Hello World')` returns `hello-world`, and punctuation is dropped with no leading or trailing hyphen (proof: test, `npm test`) | pass | [tests.txt](tests.txt) |
| `node cli.mjs "Hello, World!"` prints `hello-world` (proof: CLI run) | pass | [cli-sample.txt](cli-sample.txt) · [cli-bad-input.txt](cli-bad-input.txt) |

Project checks: tests 2/2 ([tests.txt](tests.txt)) · no type check, lint, or build scripts configured
Audit: `npm audit --omit=dev`: skipped (ENOLOCK — no lockfile; project has 0 dependencies)
