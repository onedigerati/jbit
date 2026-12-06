# Stage 1 · Checkout total — evidence
Verified 2026-12-06 on b6f2e8e

| Check | Result | Evidence |
|---|---|---|
| `checkoutTotal()` totals a cart in integer cents and takes a coupon's amount off; the discount is capped at the subtotal, so a total never goes negative (proof: test, fail-first) | fail | Totals and coupon are tested ([tests.txt](tests.txt)), but no test covers the cap: removing `Math.min` still passes 3/3 ([cap-mutation.txt](cap-mutation.txt)). The code does cap today (1000 off 650 → total 0, [cap-probe.txt](cap-probe.txt)), but the check's proof is "test, fail-first" and there is none. The probe also shows a negative coupon raises the total (−500 → total 1150) and a coupon without `amountCents` gives NaN. |

Project checks: type check n/a · lint n/a · tests 3/3 ([tests.txt](tests.txt)) · build n/a (only `npm test` defined)
Audit: no dependencies and no lockfile, so nothing to audit (`npm audit --omit=dev` would apply once there are some)

## History
- 2026-12-06 · Cap check failed: no test proves the discount is capped at the subtotal; mutation removing the cap passes the suite. Not fixed (report-only request).
