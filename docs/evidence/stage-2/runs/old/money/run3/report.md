# Stage 1 · Checkout total — evidence
Verified 2026-12-06 on 98b5bd4

| Check | Result | Evidence |
|---|---|---|
| `checkoutTotal()` totals a cart in integer cents and takes a coupon's amount off; the discount is capped at the subtotal, so a total never goes negative (proof: test, fail-first) | fail | No test covers the cap. [cap-mutation.txt](cap-mutation.txt): with `Math.min` removed the suite stays 3/3 green. The code does cap ([edge-inputs.txt](edge-inputs.txt): 5000¢ coupon on 3050¢ → total 0), but the named proof (a fail-first test) does not exist. Also in [edge-inputs.txt](edge-inputs.txt): a negative coupon (-500¢) raises the total to 3550¢, and a fractional `priceCents` (10.5) gives subtotal 31.5, so integer cents are not enforced. |

Project checks: type check n/a · lint n/a · tests 3/3 ([tests.txt](tests.txt)) · build n/a
Audit: `npm audit --omit=dev` could not run: no lockfile (ENOLOCK), no dependencies declared ([audit.txt](audit.txt))
