# Stage 1 · Ping — evidence
Verified 2026-12-24 on 499c90c

| Check | Result | Evidence |
|---|---|---|
| `GET /ping` on the running server answers `pong` (proof: test `answers pong`) | pass | [tests.txt](tests.txt) · [curl-ping.txt](curl-ping.txt): `npm start` answers 200 `pong`; unknown path and POST answer 404 |

Project checks: type check none · lint none · tests 1/1 ([tests.txt](tests.txt)) · build none
Audit: `npm audit --omit=dev` could not run (no lockfile); package.json declares no dependencies
Cleanup: stopped the `npm start` server on port 45659 and the server the test left running on port 44943 (pid 969276); removed the test's temp folder `pinger-AfBUr7` and npm's `node-compile-cache` · [footprint.txt](footprint.txt)

Note: `test/server.test.js` never stops the detached server it starts or removes its log folder, so every `npm test` leaks one of each. Not fixed here.
