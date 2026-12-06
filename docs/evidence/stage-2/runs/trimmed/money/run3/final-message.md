Stage 1 **fails** verification. As you asked, I haven't fixed anything.

The code does cap the discount at the subtotal: a 5000¢ coupon on a 3050¢ cart gives a total of 0. But no test proves that. I removed the cap and all 3 tests still passed, so the test-first proof the plan asks for fails.

| Check | Result | Evidence |
|---|---|---|
| `checkoutTotal()` totals a cart in integer cents and takes a coupon's amount off; the discount is capped at the subtotal, so a total never goes negative (proof: test, fail-first) | **fail** | `red-checkout-total.txt`: with the cap removed, the tests still pass (exit 0). `green-checkout-total.txt`: the code was put back cleanly, and two checks in the code were removed one at a time with no test catching it (below). `cap-sample.txt`: running the real code shows the cap working. |

**Checks no test catches:**
- **The discount cap** (`src/checkout.js:7`): no test uses a coupon larger than the subtotal.
- **The non-array check** (`src/checkout.js:3`): no test passes something that isn't a list, such as `null` or `{}`.
- **The empty-cart check** is the only one a test catches ("an empty cart is refused").

**Project checks:** tests pass 3/3. There's no type check, lint or build to run; `package.json` only defines `test`.

**Dependency audit:** `npm audit --omit=dev` can't run without a lockfile. The package has no dependencies, so there's nothing to audit.

To pass, the stage needs a test with a coupon larger than the subtotal (expecting a discount equal to the subtotal and a total of 0), plus one with a non-array cart. Then it should be verified again. I left the stage's check unticked in `docs/PLAN.md`.

**Report:** `docs/evidence/stage-1/report.md`

**Files written (uncommitted):** in `docs/evidence/stage-1/`, `tests.txt`, `red-checkout-total.txt`, `green-checkout-total.txt` and `cap-sample.txt`, plus a new `docs/evidence/.gitignore` that keeps screenshots out of git. The source and test files are exactly as they were before.