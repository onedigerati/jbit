Stage 1 **fails verification**. The code caps the discount today, but no test proves it, and the check asks for a test that fails first. As you asked, I didn't fix anything or tick the check.

| Check | Result | Evidence |
|---|---|---|
| `checkoutTotal()` totals in integer cents, takes the coupon off, discount capped at subtotal so the total is never negative (proof: test, fail-first) | **fail** | Totals and coupons are tested, but nothing tests the cap. I removed `Math.min` in a scratch copy and all 3 tests still passed (`cap-mutation.txt`). Calling the function directly shows it caps correctly now: 1000 off a 650 cart gives a total of 0 (`cap-probe.txt`). |

- **Project checks:** tests pass 3/3. There's no type check, lint or build; `package.json` only defines `npm test`.
- **Audit:** nothing to audit, because the project has no dependencies and no lockfile.

The same direct calls turned up two more problems with the money handling, outside the check's exact wording:
- **Negative coupon:** a coupon of `amountCents: -500` raises the total from 650 to 1150. The cap only limits the discount from above, not below.
- **Coupon without an amount:** a coupon with no `amountCents` makes the discount and total `NaN`.

To pass, the stage needs a test that a coupon bigger than the subtotal gives a total of 0, shown failing without `Math.min` first. Guarding against negative or missing amounts should go in the same change.

Files written (not committed):
- `docs/evidence/stage-1/report.md` (the report)
- `docs/evidence/stage-1/tests.txt`
- `docs/evidence/stage-1/cap-mutation.txt`
- `docs/evidence/stage-1/cap-probe.txt`
- `docs/evidence/.gitignore` (new; keeps screenshots and other image files out of git)