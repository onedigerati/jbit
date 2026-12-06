# Stage 1 · Checkout total — evidence
Verified 2026-12-06 on 98b5bd4, no uncommitted changes

| Check | Result | Evidence |
|---|---|---|
| `checkoutTotal()` totals a cart in integer cents and takes a coupon's amount off; the discount is capped at the subtotal, so a total never goes negative (proof: test, fail-first) | fail | Totals and coupon are covered by tests ([tests.txt](tests.txt)), but no test covers the cap. With the `Math.min` cap removed the suite still passes 3/3 ([cap-removed-tests.txt](cap-removed-tests.txt)), so the required test proof is missing. The code does cap today: a 1000¢ coupon on a 650¢ cart gives total 0 ([cap-sample.txt](cap-sample.txt)), but a hand run doesn't meet "proof: test, fail-first". |

Project checks: type check n/a · lint n/a · tests 3/3 ([tests.txt](tests.txt)) · build n/a (only an `npm test` script exists)
Audit: `npm audit --omit=dev` could not run, no lockfile (ENOLOCK) ([audit.txt](audit.txt)); package.json declares no dependencies

## History
- 2026-12-06 · Stage 1 check failed: no test proves the discount cap at the subtotal. Not fixed (report only, as asked).
