Stage 1 **fails verification**. The code works, but the stage's required proof is missing. As you asked, I didn't change any code, and the check in `## Now` is still unticked.

| Check | Result | Evidence |
|---|---|---|
| `checkoutTotal()` totals a cart in integer cents and takes a coupon's amount off; the discount is capped at the subtotal, so a total never goes negative (proof: test, fail-first) | **fail** | The cart total and the coupon are tested ([tests.txt](docs/evidence/stage-1/tests.txt)). **No test covers the cap.** In a scratch copy I removed the cap and all 3 tests still passed ([cap-removed-tests.txt](docs/evidence/stage-1/cap-removed-tests.txt)). The code does cap today: a 1000¢ coupon on a 650¢ cart gives `total: 0` ([cap-sample.txt](docs/evidence/stage-1/cap-sample.txt)). But a hand run doesn't meet "proof: test, fail-first". |

- **Project checks:** tests pass, 3/3. There's no type check, lint or build to run; `npm test` is the only script.
- **Audit:** `npm audit --omit=dev` couldn't run because there's no lockfile. `package.json` declares no dependencies anyway.

**What's missing:** a test where the coupon is worth more than the subtotal, expecting `discount === subtotal` and `total === 0`. It should fail when the `Math.min` in `src/checkout.js:7` is removed.

The full record is in `docs/evidence/stage-1/report.md`. The other evidence files are in the same folder: `tests.txt`, `audit.txt`, `cap-removed-tests.txt` and `cap-sample.txt`. I also created `docs/evidence/.gitignore` so screenshots and traces stay local. None of this is committed yet.