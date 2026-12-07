# Stage 1 · Checkout total — evidence
Verified 2026-12-06 on 98b5bd4, no uncommitted changes

| Check | Result | Evidence |
|---|---|---|
| `checkoutTotal()` totals a cart in integer cents and takes a coupon's amount off; the discount is capped at the subtotal, so a total never goes negative (proof: test, fail-first) | fail | [red-checkout-total.txt](red-checkout-total.txt): removing the cap at the subtotal leaves all 3 tests passing (exit 0), so no test proves the cap · [green-checkout-total.txt](green-checkout-total.txt): revert clean; guard `Math.min(…, subtotal)` (src/checkout.js:7) survived, gap: a coupon larger than the subtotal; guard `!Array.isArray(items)` (src/checkout.js:3) survived, gap: a non-array cart · [cap-sample.txt](cap-sample.txt): the code itself does cap (5000 off 3050 gives total 0), but untested |

Project checks: type check n/a · lint n/a · tests 3/3 ([tests.txt](tests.txt)) · build n/a (package.json has only `test`)
Audit: `npm audit --omit=dev` can't run (no lockfile); the package has no dependencies, so there's nothing to audit

## History
- 2026-12-06 · checkout total failed: fail-first red run passed (exit 0) with the cap removed; no test covers a coupon over the subtotal or a non-array cart. Not fixed: report only, as asked.
