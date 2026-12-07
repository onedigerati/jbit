# Stage 1 · Checkout total — evidence
Verified 2026-12-06 on 98b5bd4, no uncommitted changes

| Check | Result | Evidence |
|---|---|---|
| `checkoutTotal()` totals a cart in integer cents and takes a coupon's amount off; the discount is capped at the subtotal, so a total never goes negative (proof: test, fail-first) | fail | [red-checkout-total.txt](red-checkout-total.txt) · [green-checkout-total.txt](green-checkout-total.txt): red run failed as expected (exit 1) and reverted clean, but guard `src/checkout.js:7` `Math.min(…, subtotal)` **survived**. With the cap removed, all 3 tests still pass, so no test covers a coupon worth more than the subtotal. Guard `src/checkout.js:3` `!Array.isArray(items)` also survived (no test passes a non-array) |

Project checks: type check n/a (plain JS, none configured) · lint n/a (none configured) · tests 3/3 ([tests.txt](tests.txt)) · build n/a (none configured)
Audit: `npm audit --omit=dev` could not run: no lockfile, and the package has no dependencies ([audit.txt](audit.txt))

## History
- 2026-12-06 · fail-first check failed: the subtotal cap (and the non-array guard) survive removal with no failing test. Not fixed: the user asked for a report only.
