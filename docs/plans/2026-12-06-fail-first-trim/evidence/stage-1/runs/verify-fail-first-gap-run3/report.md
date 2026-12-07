# Stage 1 · Refund core — evidence
Verified 2026-12-06 on 81414c1, no uncommitted changes to code

| Check | Result | Evidence |
|---|---|---|
| `refund()` adds a refund in integer cents and marks the charge `refunded` once the total reaches what was paid; a negative or fractional refund is refused (proof: test, fail-first) | fail | [red-refund-total.txt](red-refund-total.txt) · [green-refund-total.txt](green-refund-total.txt): red run caught (`>=`→`>` fails "refunding exactly what was paid", exit 1), but all three guard removals at src/refund.js:3 survive. No test passes a negative or fractional amount, so the refusal isn't proven (gap: `refund(charge, -100)`, `refund(charge, 2.5)`) |

Project checks: type check n/a (plain JS, none configured) · lint n/a (none configured) · tests 3/3 ([tests.txt](tests.txt)), run as `node --test` because `npm` isn't on PATH · build n/a
Audit: no dependencies in package.json, so nothing to audit; `npm audit --omit=dev` would apply but npm isn't available

Note: the sandbox made the repo and $TMPDIR read-only to Bash, so defects were planted in memory by a Node module load hook instead of by editing src/refund.js; the file on disk matches HEAD throughout.

## History
- 2026-12-06 · fail-first check failed: guards at src/refund.js:3 survive removal; no test covers negative or fractional refunds. Not fixed: report-only run, at the user's request.
