Stage 1 **fails** verification. The code works, but its tests don't prove the coupon cap. You asked for a report only, so I didn't fix anything and left the check in the plan unticked.

| Check | Result | Evidence |
|---|---|---|
| `checkoutTotal()` totals in integer cents and takes the coupon off; the discount is capped at the subtotal (proof: test, fail-first) | **fail** | `red-checkout-total.txt` · `green-checkout-total.txt` · `cap-sample.txt` |

**What happened in the fail-first run:**
- **Red run passed:** I broke the subtotal so it ignored quantity, and 2 tests failed as they should (exit 1). I then copied the original file back; it matches exactly and the working tree is unchanged.
- **Guards:** I removed each guard in `checkoutTotal()` one at a time and reran the tests:
  - The empty-cart check (`items.length === 0`) is caught by the test "an empty cart is refused".
  - **Gap:** removing the cap at `src/checkout.js:7` (`Math.min(…, subtotal)`) leaves all 3 tests passing. No test uses a coupon bigger than the subtotal, which is exactly the "never goes negative" part of the check.
  - **Gap:** removing `!Array.isArray(items)` at `src/checkout.js:3` also leaves all tests passing. No test passes something other than an array, which currently gives a `RangeError`.
- **The code does cap correctly:** a 5000¢ coupon on the 3050¢ cart gives a discount of 3050 and a total of 0 (`cap-sample.txt`). Only the proof is missing.

**Project checks:** all 3 tests pass (`tests.txt`). There's no type check, lint or build; `npm test` is the only script.
**Audit:** `npm audit` couldn't run because there's no lockfile, but the project has no dependencies, so there's nothing to audit.

**To fix (not done):** add tests for a coupon larger than the subtotal (expect a total of 0) and for a non-array cart, then re-verify.

The report is at `docs/evidence/stage-1/report.md`. Alongside it I wrote `tests.txt`, `red-checkout-total.txt`, `green-checkout-total.txt` and `cap-sample.txt`, and created `docs/evidence/.gitignore`. Nothing is committed.