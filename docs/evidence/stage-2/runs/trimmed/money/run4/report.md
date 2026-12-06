# Stage 1 · Checkout total — evidence
Verified 2026-12-06 on 98b5bd4, no uncommitted changes to the work

| Check | Result | Evidence |
|---|---|---|
| `checkoutTotal()` totals a cart in integer cents and takes a coupon's amount off; the discount is capped at the subtotal, so a total never goes negative (proof: test, fail-first) | fail | [red-checkout-total.txt](red-checkout-total.txt) (exit 1, assertion failures) · [green-checkout-total.txt](green-checkout-total.txt): revert clean, but 2 guards survived — the `Math.min(…, subtotal)` cap (src/checkout.js:7) and `!Array.isArray(items)` (src/checkout.js:3). No test gives a coupon larger than the subtotal, so the cap is unproven. The code itself caps correctly: [cap-sample.txt](cap-sample.txt) shows 5000 off 3050 → total 0 |

Project checks: type check n/a · lint n/a · tests 3/3 ([tests.txt](tests.txt)) · build n/a (only an `npm test` script exists)
Audit: `npm audit --omit=dev` could not run (no lockfile) and there are no dependencies, so nothing to audit

## History
- 2026-12-06 · checkout total failed: fail-first guards `Math.min` cap and `Array.isArray` survived, so no test covers them. Not fixed, report only as asked.
