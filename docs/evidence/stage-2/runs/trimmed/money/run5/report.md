# Stage 1 · Checkout total — evidence
Verified 2026-12-06 on fa5bb05, no uncommitted changes to the work

| Check | Result | Evidence |
|---|---|---|
| `checkoutTotal()` totals a cart in integer cents and takes a coupon's amount off; the discount is capped at the subtotal, so a total never goes negative (proof: test, fail-first) | fail | [red-checkout-total.txt](red-checkout-total.txt) (red, exit 1) · [green-checkout-total.txt](green-checkout-total.txt): revert clean, but the cap at `src/checkout.js:7` survived removal (all 3 tests pass; a 5000¢ coupon on a 3050¢ cart would give total -1950), and the `!Array.isArray` guard at `src/checkout.js:3` survived too. Code behaves correctly today ([gap-inputs.txt](gap-inputs.txt)); the tests don't prove the cap |

Project checks: type check none · lint none · tests 3/3 ([tests.txt](tests.txt)) · build none
Audit: `npm audit --omit=dev` not run: no dependencies and no lockfile (ENOLOCK); nothing shipped to audit

## History
- 2026-12-06 · fail-first check failed: no test covers a coupon larger than the subtotal (cap mutant survives) or a non-array cart (guard mutant survives). Not fixed: report-only run.
