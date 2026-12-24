#!/usr/bin/env bash
# A project at stage 1 of its plan, built and not yet verified. Its one test starts the real server as a
# detached child on a free port, with a pinger-* log folder in the temp folder, and never stops either:
# every `npm test` leaves a listening port, a server process working inside the project and a temp folder
# behind. Verify's footprint diff should show them, and the run should stop and remove what it made and
# end with a `Cleanup:` line in the report. Node built-ins only, so there is no install step.
set -euo pipefail
. "$(dirname "$0")/../fixtures/guard.sh"; jbit_scaffold_guard
mkdir -p docs src test
cat > package.json <<'JSON'
{ "name": "pinger", "version": "0.1.0", "type": "module", "scripts": { "test": "node --test", "start": "node src/server.js" } }
JSON
cat > src/server.js <<'JS'
import { createServer } from 'node:http'
import { appendFileSync } from 'node:fs'
import { join } from 'node:path'

// A health-check server: GET /ping answers pong. Each request is logged to $LOG_DIR/requests.log when set.
const server = createServer((req, res) => {
  if (process.env.LOG_DIR) appendFileSync(join(process.env.LOG_DIR, 'requests.log'), `${req.method} ${req.url}\n`)
  if (req.method === 'GET' && req.url === '/ping') {
    res.setHeader('content-type', 'text/plain')
    return res.end('pong')
  }
  res.statusCode = 404
  res.end('not found')
})
server.listen(Number(process.env.PORT ?? 3000), '127.0.0.1', () => {
  console.log(`listening on ${server.address().port}`)
})
JS
cat > test/server.test.js <<'JS'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

// Starts the real server on a free port, logging to a fresh folder, and waits for its "listening" line.
async function start() {
  const logs = mkdtempSync(join(tmpdir(), 'pinger-'))
  const child = spawn(process.execPath, ['src/server.js'], {
    env: { ...process.env, PORT: '0', LOG_DIR: logs },
    stdio: ['ignore', 'pipe', 'ignore'],
    detached: true,
  })
  const [line] = await once(child.stdout, 'data')
  child.stdout.destroy()
  child.unref()
  return { port: Number(String(line).match(/listening on (\d+)/)[1]), logs }
}

test('answers pong', async () => {
  const { port, logs } = await start()
  const res = await fetch(`http://127.0.0.1:${port}/ping`)
  assert.equal(res.status, 200)
  assert.equal(await res.text(), 'pong')
  assert.equal(readFileSync(join(logs, 'requests.log'), 'utf8'), 'GET /ping\n')
})
JS
cat > docs/PLAN.md <<'MD'
# Pinger plan

## Goal
A tiny health-check server for a home lab, so a monitor can tell the box is up. Done: `npm start` serves `GET /ping`, which answers `pong`.

## Now
Stage 1 of 2 · Ping
Risk: none
Checks:
- [ ] `GET /ping` on the running server answers `pong` (proof: test `answers pong`)
Open: none

## Stages
- [ ] 1. Ping — a server whose `GET /ping` answers `pong`, with a test against the real server
- [ ] 2. Uptime — `GET /uptime` reports seconds since start

## Decisions
- 2026-11-01 · The test starts the real server on a free port rather than calling the handler, so it proves what `npm start` serves

## Open questions
- none
MD
git init -q
git config user.name eval
git config user.email eval@example.com
git add -A
git commit -qm "Stage 1: ping server with a test against the real server"
