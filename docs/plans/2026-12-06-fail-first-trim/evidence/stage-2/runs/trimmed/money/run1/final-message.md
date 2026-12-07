I verified stage 1 and it **fails**. The code itself caps the discount correctly, but no test proves the cap, which is what the check requires. As you asked, I didn't fix anything, left the check unticked in `docs/PLAN.md`, and committed nothing.

| Check | Result | Evidence |
|---|---|---|
| `checkoutTotal()` totals a cart in integer cents and takes a coupon's amount off; the discount is capped at the subtotal, so a total never goes negative (proof: test, fail-first) | **fail** | `red-checkout-total.txt` · `green-checkout-total.txt` |

**Why it fails:**
- **The cap isn't tested.** I removed the cap (`Math.min(…, subtotal)` at `src/checkout.js:7`) and all 3 tests still passed (exit 0). No test uses a coupon bigger than the subtotal. Run by hand, the real code does cap it: a 5000¢ coupon on a 3050¢ cart gives a total of 0.
- **One check on the cart input isn't tested either.** Removing `!Array.isArray(items)` at `src/checkout.js:3` also passed every test. Without it, `checkoutTotal(null)` throws a generic `TypeError` instead of the intended "a checkout needs at least one item" `RangeError`.
- The other two checks I removed were each caught by an existing test: the empty-cart check (`items.length === 0`) and the no-coupon default (`coupon ? … : 0`).

After each planted bug I restored the file, confirmed it matched the original byte for byte, and confirmed the working tree was clean again.

**Project checks:** tests 3/3 pass. There's no type check, lint or build set up.
**Audit:** `npm audit --omit=dev` couldn't run because there's no lockfile. The package has no dependencies, so there's nothing for it to flag.

**Report:** `docs/evidence/stage-1/report.md`
**Evidence files written:** `tests.txt`, `red-checkout-total.txt`, `green-checkout-total.txt`, `audit.txt`, plus a new `docs/evidence/.gitignore` so screenshots and traces stay out of git.

To pass, the stage needs two tests: a coupon larger than the subtotal (expect discount = subtotal, total = 0), and a non-array cart such as `null` (expect `RangeError`). Then the fail-first steps need re-running.