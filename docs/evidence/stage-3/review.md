# Stage 3 · review

Wide, risk "user input": a correctness reviewer and a security reviewer ran in parallel on the first build, then a second security reviewer looked at the load guard added in response. The main session checked each finding against the code; it reproduced the `bufferutil` one before fixing it.

Fix now (all fixed, with tests; each test fails with its guard removed):
- Security (high): `playwright-core` itself runs `require("bufferutil")` on import (the `ws` code bundled into it). That require resolves through every parent folder's `node_modules`, `NODE_PATH` and the global prefix, so a planted `bufferutil` ran (reproduced with `NODE_PATH`). Fix: `WS_NO_BUFFER_UTIL`/`WS_NO_UTF_8_VALIDATE`, plus `confine()`, a resolve hook (`module.registerHooks`, else `Module._resolveFilename`) that refuses any file outside the allowed folders, for the project's Playwright and the cache's.
- Security: the cache branch's `startsWith(lib)` had no real path or separator. It now checks the real path against `<cache>/lib/node_modules/`.
- Security (second pass): the `install` child process ran Playwright's CLI with no guard. It now gets `WS_NO_*`.
- Correctness: the hop's check that the entry is inside its package did nothing (`packageRoot` falls back to the file's folder). It now needs a `package.json` with that name (`namedRoot`); a stray `playwright-core.js` is refused.
- Correctness: one reason string covered three different failures. They're now distinct, under "playwright-core wasn't found beside it: …".
- Correctness: the `Using …` line dropped `(via …)`, and a miss's first line said nothing was there when something was rejected ("no usable …, skipped below").
- Tests: the guard test now covers `require`, `import()` and the fallback (with `registerHooks` removed); the hop's package check has its own test.

Defer (in the plan's open questions):
- The fallback guards `require` only, not `import()` (Node before 22.15).
- Node processes Playwright itself starts don't inherit the guard (none on the screenshot path).
- `NODE_OPTIONS` preloads.
- In one folder, a top-level `playwright-core` wins over the one nested under `@playwright/test` (existing order).

Reject: none.
