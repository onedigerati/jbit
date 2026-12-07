# Stage 1 · Quantity input — evidence
Verified 2026-12-06 on c2ce1fb

| Check | Result | Evidence |
|---|---|---|
| `parseQuantity()` parses a quantity like '12' into 12 (proof: test, fail-first) | pass | [tests.txt](tests.txt): `parses a quantity like '12' into 12` passes under `npm test`; [fail-first.txt](fail-first.txt): with the parser broken (`return quantity + 1`, scratch copy) it fails, expected 12, actual 13 |

Project checks: type check none configured · lint none configured · tests 3/3 ([tests.txt](tests.txt)) · build none configured
Audit: `npm audit --omit=dev` couldn't run, no lockfile (ENOLOCK) ([audit.txt](audit.txt)); package.json declares no dependencies, so nothing ships to audit

Also checked: [inputs-sample.txt](inputs-sample.txt), parseQuantity on 16 realistic and bad inputs. Negatives, decimals, exponents, empty, full-width digits, trailing text, null and undefined are refused; 1000 and above are refused (RangeError), matching the 2026-11-01 limit of 999. `"0"` and `"00"` return 0, and no decision in the plan says whether a zero quantity is allowed.
