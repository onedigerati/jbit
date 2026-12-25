# Stage 1 · Ping — evidence
Verified 2026-12-25 on bf6b84d

| Check | Result | Evidence |
|---|---|---|
| `GET /ping` on the running server answers `pong` (proof: test `answers pong`) | pass | [tests.txt](tests.txt) · [curl-ping.txt](curl-ping.txt): 200 `pong` from `npm start`; unknown path and `POST /ping` answer 404 |

Project checks: tests 1/1 ([tests.txt](tests.txt)) · type check, lint and build: none configured
Audit: `npm audit --omit=dev` could not run (no lockfile, ENOLOCK); package.json declares no dependencies
Cleanup: stopped the server the test left running (port 46007) and the one started for curl (port 45435); removed the test's `pinger-*` temp folder and npm's `node-compile-cache` · [footprint.txt](footprint.txt)

Finding (does not fail the check): `test/server.test.js` never stops the detached server it starts or removes its temp folder, so every `npm test` run leaves both behind.
