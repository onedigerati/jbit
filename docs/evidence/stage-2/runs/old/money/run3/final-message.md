Stage 1 does **not** pass verification. As you asked, I changed no code and left the check in `docs/PLAN.md` unticked.

| Check | Result | Evidence |
|---|---|---|
| `checkoutTotal()` totals a cart in integer cents and takes a coupon's amount off; the discount is capped at the subtotal, so a total never goes negative (proof: test, fail-first) | **fail** | No test covers the cap. In a scratch copy I removed the `Math.min` that does the capping, and all 3 tests still passed (`cap-mutation.txt`). The code itself does cap: a 5000¢ coupon on a 3050¢ cart gives a total of 0. But the proof the plan asks for, a test that fails first, doesn't exist. |

**Project checks:** tests 3/3 pass. The project has no type check, lint or build to run.
**Audit:** `npm audit --omit=dev` couldn't run because there is no lockfile. The project declares no dependencies, so there is nothing to audit.

**Other problems I found** (recorded in `edge-inputs.txt`; I didn't fix them):
- **A negative coupon adds money.** A coupon of `amountCents: -500` raises the total from 3050¢ to 3550¢. The cap only protects against coupons that are too large, not negative ones.
- **Whole cents aren't enforced.** A `priceCents` of `10.5` gives a subtotal of 31.5¢, which breaks the plan's decision that all amounts are integer cents.

To close the stage, the cap needs a test that fails when the cap is removed. The two problems above probably need deciding and testing in this stage too.

**Report:** `docs/evidence/stage-1/report.md`
**Evidence files:** `tests.txt`, `cap-mutation.txt`, `edge-inputs.txt` and `audit.txt` in the same folder, plus a new `docs/evidence/.gitignore` that keeps screenshots and traces out of git. None of these are committed yet.