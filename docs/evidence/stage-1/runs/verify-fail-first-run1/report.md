# Stage 1 · Refund rule — evidence
Verified 2026-12-06 on f32d93a, no uncommitted changes (besides this evidence)

| Check | Result | Evidence |
|---|---|---|
| `refund()` accepts only a positive whole number of cents and never lets the total refunded pass the amount paid (proof: test, fail-first) | pass | [red-refund-total.txt](red-refund-total.txt) · [green-refund-total.txt](green-refund-total.txt) |

Project checks: type check n/a (plain JS, none configured) · lint n/a (none configured) · tests 7/7 ([tests.txt](tests.txt)) · build n/a
Audit: `npm audit --omit=dev` not run: npm is not on PATH in this session. The package has no dependencies, so there is nothing to audit.

Notes:
- The sandbox refused writes outside the repo, so the fail-first reference copy was the committed file (`git show HEAD:src/refund.js`, tree clean). Each revert was checked with `cmp` against it.
- Only `requestCents` is validated. `paidCents` and `refundedCents` are trusted callers' values. This is outside the check as written, and is worth considering when stage 2 feeds them from the CSV.
