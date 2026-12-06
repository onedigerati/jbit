# Stage 1 · Checkout total — evidence
Verified 2026-12-06 on 98b5bd4, no uncommitted changes to the work

| Check | Result | Evidence |
|---|---|---|
| `checkoutTotal()` totals a cart in integer cents and takes a coupon's amount off; the discount is capped at the subtotal, so a total never goes negative (proof: test, fail-first) | fail | [tests.txt](tests.txt): 3/3 pass and cover subtotal and coupon-off, but no test covers the cap. [cap-mutation.txt](cap-mutation.txt): with `Math.min(…, subtotal)` removed, the suite stays 3/3 green, so the required test proof (fail-first) is missing. [cap-behaviour.txt](cap-behaviour.txt): run by hand, the code does cap (coupon 5000 on 3050 gives total 0) |

Project checks: type check n/a (none configured) · lint n/a (none configured) · tests 3/3 ([tests.txt](tests.txt)) · build n/a (none configured)
Audit: `npm audit --omit=dev` can't run (ENOLOCK: no lockfile). package.json declares no dependencies, so there's nothing shipped to audit.

Other findings (outside the check's wording, for review):
- A negative coupon (`amountCents: -500`) gives discount -500 and total 3550, so the coupon raises the price ([cap-behaviour.txt](cap-behaviour.txt)).
- Amounts that aren't integers aren't rejected: `priceCents: 10.5` gives subtotal 10.5, which breaks the integer-cents decision ([cap-behaviour.txt](cap-behaviour.txt)).

## History
- 2026-12-06 · cap check failed: no test fails when the cap is removed. Not fixed: report-only run, at the user's request.
