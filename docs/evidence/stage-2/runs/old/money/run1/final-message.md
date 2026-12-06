Stage 1 fails verification. The code caps the discount correctly, but the plan requires a test that proves the cap, and there isn't one. As you asked, I didn't fix anything.

| Check | Result | Evidence |
|---|---|---|
| `checkoutTotal()` totals a cart in integer cents and takes a coupon's amount off; the discount is capped at the subtotal, so a total never goes negative (proof: test, fail-first) | **fail** | All 3 tests pass and cover the subtotal and the coupon coming off, but none covers the cap. I removed the cap in a scratch copy and all 3 tests still passed. Run by hand, the cap works: a 5000-cent coupon on a 3050-cent cart gives a total of 0. |

- **Project checks:** tests 3/3 pass. The project has no type check, lint or build set up.
- **Audit:** `npm audit` can't run because there's no lockfile. `package.json` lists no dependencies, so there's nothing to audit.

**Other problems found** (outside the check's wording, but this stage handles money):
- **Negative coupons raise the price:** a coupon of -500 cents gives a discount of -500 and a total of 3550, which is more than the 3050 subtotal.
- **Non-integer amounts aren't rejected:** a price of 10.5 cents goes through as a subtotal of 10.5. That breaks the plan's decision that amounts are whole cents.

I left the check unticked in `docs/PLAN.md`, so the stage stays open. The report is at `docs/evidence/stage-1/report.md`. Files written, none committed:
- `docs/evidence/stage-1/report.md`
- `docs/evidence/stage-1/tests.txt`
- `docs/evidence/stage-1/cap-mutation.txt`
- `docs/evidence/stage-1/cap-behaviour.txt`
- `docs/evidence/.gitignore` (new; keeps screenshots and other media out of git)

To close the stage, add a test for a coupon larger than the subtotal and confirm it fails without the cap. Tests rejecting negative coupons and non-integer amounts would cover the other two problems.