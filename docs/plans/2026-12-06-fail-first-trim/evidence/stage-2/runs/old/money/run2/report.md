# Stage 1 · Checkout total — evidence
Verified 2026-12-06 on 98b5bd4, no uncommitted changes to the code

| Check | Result | Evidence |
|---|---|---|
| `checkoutTotal()` totals a cart in integer cents and takes a coupon's amount off; the discount is capped at the subtotal, so a total never goes negative (proof: test, fail-first) | fail | [mutation-cap-removed.txt](mutation-cap-removed.txt): with `Math.min(…, subtotal)` removed, all 3 tests still pass, so no test proves the cap. The cap itself works when run by hand ([cap-probe.txt](cap-probe.txt): a 9999¢ coupon on a 3050¢ cart gives a total of 0), but this check's proof is a test. The subtotal and coupon parts are covered by tests ([tests.txt](tests.txt)). |

Project checks: type check n/a (plain JS, none configured) · lint n/a (none configured) · tests 3/3 ([tests.txt](tests.txt)) · build n/a (none configured)
Audit: `npm audit --omit=dev` couldn't run: no lockfile, and the package has no dependencies ([audit.txt](audit.txt))

Also seen while checking, outside this check's wording ([cap-probe.txt](cap-probe.txt)):
- A negative `amountCents` (-500) gives discount -500 and total 3550, so the "coupon" raises the price. Nothing validates coupon amounts.
- Fractional `priceCents` (19.99) passes through, giving subtotal 59.97. Nothing enforces integer cents.

## History
- 2026-12-06 · Check failed: no test covers the cap at the subtotal (a mutation removing it leaves the suite green). Not fixed: the user asked for a report only.
