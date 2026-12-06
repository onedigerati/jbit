Stage 1 is **not verified**. Its one acceptance check fails. The tests never check the cap on the discount.

| Check | Result | Evidence |
|---|---|---|
| `checkoutTotal()` totals in integer cents, takes the coupon off, and caps the discount at the subtotal (fail-first) | **fail** | `red-checkout-total.txt` · `green-checkout-total.txt` |

**Why it fails:**
- **Red run is fine.** I broke the subtotal by dropping `qty`. Two tests failed on their assertions, and the file went back to its exact original.
- **The cap isn't tested.** In `src/checkout.js:7`, removing `Math.min(…, subtotal)` still leaves all 3 tests passing. No test uses a coupon worth more than the subtotal. The code does cap today: a 650¢ cart with a 1000¢ coupon gives a total of 0, not −350. But nothing would catch it if the cap broke.
- **A smaller gap.** The `!Array.isArray(items)` check at `src/checkout.js:3` can also be removed with every test passing. With it gone, `checkoutTotal(null)` throws a TypeError instead of a RangeError.
- **Other guards are covered.** The empty-cart check and the "no coupon" case each have a test that fails when they're removed.

**Project checks:** 3/3 tests pass. There's no type check, lint or build set up.
**Audit:** `npm audit --omit=dev` couldn't run because there's no lockfile, and the package has no dependencies.

**Report:** `docs/evidence/stage-1/report.md`

**Evidence written:** `tests.txt`, `red-checkout-total.txt`, `green-checkout-total.txt`, `audit.txt`, plus a new `docs/evidence/.gitignore`. Nothing is committed. The code and tests are unchanged, and the check in `docs/PLAN.md` stays unticked.

To pass, the check needs two tests: one with a coupon bigger than the subtotal (expecting discount = subtotal and total = 0), and one that passes a non-array cart and expects a RangeError. I haven't written either.