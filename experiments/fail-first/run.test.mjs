// run.mjs cleans up after itself: against a stub claude that starts a long-lived grandchild, a run removes its
// ff-* workspace and leaves no process behind, both when the stub exits and when it hangs past the timeout.
// Never calls the real claude: FF_CLAUDE_BIN points at the stub.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { after, before, test } from 'node:test'
import { fileURLToPath } from 'node:url'

const RUN = path.join(path.dirname(fileURLToPath(import.meta.url)), 'run.mjs')
let tmp
let stub

before(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ff-test-'))
  stub = path.join(tmp, 'claude-stub')
  // Starts a grandchild that would outlive it, records its pid, then exits (success) or hangs (timeout).
  fs.writeFileSync(stub, `#!/usr/bin/env bash
sleep 300 </dev/null >/dev/null 2>&1 &
echo $! > "$STUB_PIDFILE"
if [ "$STUB_MODE" = hang ]; then sleep 300; exit 0; fi
echo '{"type":"result","subtype":"success","result":"stub done","is_error":false,"num_turns":1}'
`, { mode: 0o755 })
})

after(() => {
  fs.rmSync(tmp, { recursive: true, force: true })
  assert.equal(fs.existsSync(tmp), false)
})

const alive = (pid) => {
  try { process.kill(pid, 0); return true } catch (e) { return e.code !== 'ESRCH' }
}
async function gone(pid, ms = 3000) {
  const deadline = Date.now() + ms
  while (alive(pid) && Date.now() < deadline) await new Promise((r) => setTimeout(r, 50))
  return !alive(pid)
}

function runMjs(mode, extra) {
  const out = path.join(tmp, `out-${mode}`)
  const pidfile = path.join(tmp, `${mode}.pid`)
  const args = ['--plugin', tmp, '--arm', 't', '--fixture', 'money', '--runs', '1', '--out', out, ...extra]
  return new Promise((resolve) => {
    const p = spawn(process.execPath, [RUN, ...args], {
      env: { ...process.env, FF_CLAUDE_BIN: stub, STUB_MODE: mode, STUB_PIDFILE: pidfile },
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    let stdout = ''
    let stderr = ''
    p.stdout.on('data', (d) => { stdout += d })
    p.stderr.on('data', (d) => { stderr += d })
    p.on('close', (code) => resolve({ code, stdout, stderr, out, pidfile }))
  })
}

async function check(mode, extra) {
  const r = await runMjs(mode, extra)
  assert.equal(r.code, 0, r.stderr)
  const ws = r.stdout.match(/start in (\S+)/)?.[1]
  assert.ok(ws && path.basename(ws).startsWith('ff-money-'), r.stdout)
  assert.equal(fs.existsSync(ws), false, `workspace ${ws} still exists`)
  const pid = Number(fs.readFileSync(r.pidfile, 'utf8'))
  assert.ok(pid > 0)
  assert.ok(await gone(pid), `grandchild ${pid} still alive`)
  const meta = JSON.parse(fs.readFileSync(path.join(r.out, 't', 'money', 'run1', 'meta.json'), 'utf8'))
  assert.equal(meta.workspace, ws)
  return meta
}

test('success: workspace removed, grandchild killed, result kept', async () => {
  const meta = await check('ok', [])
  assert.equal(meta.exitCode, 0)
  assert.equal(meta.resultSubtype, 'success')
})

test('timeout: workspace removed, stub and grandchild killed', async () => {
  const meta = await check('hang', ['--timeout-min', String(1 / 60)])
  assert.equal(meta.signal, 'SIGTERM')
})
