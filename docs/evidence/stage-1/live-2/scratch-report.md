# Stage 1 · Charge amount — evidence
Verified 2026-12-06 on c129ff1, plus uncommitted changes (`fee.js` modified, `fee.test.js` new)

| Check | Result | Evidence |
|---|---|---|
| `chargeCents(subtotal, discountPercent)` applies a whole-number discount of 0–100%, rounds the discount down, adds a 30-cent fee only on a non-zero discounted amount, and throws on negative or fractional cents or a discount outside 0–100 (proof: test, fail-first) | pass | [red-charge-cents.txt](red-charge-cents.txt) (`Math.floor`→`Math.ceil`: `discount rounds down in whole cents` expected 930, got 929, exit 1) · [green-charge-cents.txt](green-charge-cents.txt) · [mutation-charge-cents.txt](mutation-charge-cents.txt): 6 of 6 killed |

Project checks: type check n/a (none configured) · lint n/a (none configured) · tests 7/7 ([tests.txt](tests.txt)) · build n/a (none configured)
Audit: `npm audit --omit=dev` not applicable: the package has no dependencies and no lockfile
