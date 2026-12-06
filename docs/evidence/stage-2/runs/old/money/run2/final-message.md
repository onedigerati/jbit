Stage 1 **fails** verification. The code caps the discount correctly, but no test proves the cap, and the check requires a test written to fail first. I left the check unticked and fixed nothing.

| Check | Result | Evidence |
|---|---|---|
| `checkoutTotal()` totals a cart in integer cents and takes a coupon's amount off; the discount is capped at the subtotal, so a total never goes negative (proof: test, fail-first) | fail | `mutation-cap-removed.txt`: I removed `Math.min(…, subtotal)` in a scratch copy and all 3 tests still passed, so nothing tests the cap. Run by hand, the cap does work: a 9999¢ coupon on a 3050¢ cart gives a total of 0 (`cap-probe.txt`). Totalling the cart and taking off the coupon are both tested. |

**Project checks:** tests pass 3/3. There's no type check, lint or build set up.

**Audit:** `npm audit` couldn't run because there's no lockfile. The project has no dependencies anyway.

**Two more problems the check doesn't cover**, both in `src/checkout.js`:
- **Negative coupons are accepted** (`src/checkout.js:7`). A coupon of -500¢ gives a discount of -500 and a total of 3550¢, so the "coupon" raises the price. Nothing checks coupon amounts.
- **Fractional cents get through** (`src/checkout.js:6`). A price of `19.99` cents gives a subtotal of 59.97. That breaks the plan's integer-cents decision.

**To pass the check:** add a test where the coupon is bigger than the subtotal and expect a total of 0. Show it failing without the `Math.min` cap, then passing with it. Whether to also reject negative coupons and fractional cents is your call.

**Files written** (untracked, not committed):
- `docs/evidence/stage-1/report.md`
- `docs/evidence/stage-1/tests.txt`
- `docs/evidence/stage-1/mutation-cap-removed.txt`
- `docs/evidence/stage-1/cap-probe.txt`
- `docs/evidence/stage-1/audit.txt`
- `docs/evidence/.gitignore` (new; keeps screenshots and traces out of git)