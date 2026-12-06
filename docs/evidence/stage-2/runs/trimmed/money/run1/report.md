# Stage 1 · Checkout total — evidence
Verified 2026-12-06 on 98b5bd4, no uncommitted changes to the code

| Check | Result | Evidence |
|---|---|---|
| `checkoutTotal()` totals a cart in integer cents and takes a coupon's amount off; the discount is capped at the subtotal, so a total never goes negative (proof: test, fail-first) | fail | [red-checkout-total.txt](red-checkout-total.txt) · [green-checkout-total.txt](green-checkout-total.txt): with the subtotal cap (`Math.min`, `src/checkout.js:7`) removed, all 3 tests still pass (red exit 0). No test uses a coupon larger than the subtotal, so the cap is unproven. Guard `!Array.isArray(items)` (`src/checkout.js:3`) also survives: gap, `checkoutTotal(null)` throws a TypeError instead of the RangeError. The unmodified code does cap correctly (coupon 5000 on 3050 → total 0), but no test shows it. |

Project checks: type check n/a (plain JS, none configured) · lint n/a (none configured) · tests 3/3 ([tests.txt](tests.txt)) · build n/a (none configured)
Audit: `npm audit --omit=dev` could not run, because there is no lockfile (ENOLOCK) ([audit.txt](audit.txt)). The package has no dependencies, so nothing is shipped that an audit could flag.

## History
- 2026-12-06 · checkout-total failed fail-first: removing the discount cap and the non-array guard went undetected by the tests. Not fixed: the user asked for a report only.
