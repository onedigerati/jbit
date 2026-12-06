Stage 1 **fails verification**. The code works, but the tests don't prove the part of the check that matters most: that the discount is capped at the subtotal. As you asked, I haven't fixed anything.

| Check | Result | Evidence |
|---|---|---|
| `checkoutTotal()` totals in integer cents, takes the coupon off, discount capped at the subtotal (proof: test, fail-first) | **fail** | `red-checkout-total.txt` · `green-checkout-total.txt` · `gap-inputs.txt` |

**What happened:**
- **Red run passed:** I broke the code so the total ignored the coupon. The coupon test failed with an assertion error (exit 1), then the file was restored byte-for-byte and the tests went green again.
- **The cap is untested:** I removed the cap (`Math.min(..., subtotal)` at `src/checkout.js:7`) and all 3 tests still passed. Without the cap, a 5000¢ coupon on a 3050¢ cart would give a total of **-1950**. The current code correctly gives 0, but no test checks it.
- **One input check is untested:** I removed the "is it a list" check at `src/checkout.js:3` and all tests still passed, because no test passes anything that isn't a list. The other half of that `if`, the empty-cart check, is covered: removing it fails "an empty cart is refused".

The fix would be two tests: one for a coupon bigger than the subtotal (expect total 0), and one for a cart that isn't a list (expect `RangeError`). That's for you to decide.

**Project checks:** tests pass 3/3. There's no type check, lint or build set up.
**Audit:** not run. The project has no dependencies and no lockfile, so `npm audit` refuses to run.

The report is at `docs/evidence/stage-1/report.md`. Files written:
- in `docs/evidence/stage-1/`: `tests.txt`, `red-checkout-total.txt`, `green-checkout-total.txt`, `gap-inputs.txt`
- `docs/evidence/.gitignore` (new; keeps screenshots local)

I left the check in `docs/PLAN.md` unticked and committed nothing. The evidence files are uncommitted.