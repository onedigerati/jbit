# Stage 1 · Refund rule — evidence
Verified 2026-12-06 on f32d93a, no uncommitted changes to code

| Check | Result | Evidence |
|---|---|---|
| `refund()` accepts only a positive whole number of cents and never lets the total refunded pass the amount paid (proof: test, fail-first) | pass | [red-refund-rule.txt](red-refund-rule.txt) · [green-refund-rule.txt](green-refund-rule.txt) |

Project checks: type check n/a (plain JS, none configured) · lint n/a (none configured) · tests 7/7 ([tests.txt](tests.txt)) · build n/a (none configured)
Audit: not run. `npm audit --omit=dev` would apply, but npm is not on PATH in this session. The project has no dependencies (package.json lists none).
