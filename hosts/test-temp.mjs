// Temp folders and child processes for the host tests, cleaned up however the test process ends.
// A process stopped by SIGINT or SIGTERM never runs its 'exit' handlers, so a plain
// process.on('exit', rm) leaves its folders behind on a cancelled run or a runner timeout.
// makeTemp registers each folder; the first use installs one 'exit' handler and one SIGINT and
// one SIGTERM handler per process, shared by every file that imports this module (even under
// --test-isolation=none, and even if the module is loaded twice under different URLs).
import { mkdtempSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const KEY = Symbol.for('jbit.hosts.test-temp')
const CODES = { SIGINT: 130, SIGTERM: 143 }

function state() {
  if (globalThis[KEY]) return globalThis[KEY]
  const s = { temps: new Set(), children: new Set() }
  globalThis[KEY] = s
  process.on('exit', cleanup)
  for (const sig of Object.keys(CODES)) {
    const onSignal = () => {
      cleanup()
      // Another listener (the node test runner's own, under --test-isolation=none) owns the exit:
      // the folders are already gone, so leave the exit to it rather than cut its report short.
      if (process.listeners(sig).some(l => l !== onSignal)) return
      process.exit(CODES[sig])
    }
    process.on(sig, onSignal)
  }
  // Under node --test a Ctrl-C stops the runner first; the file's process, busy in spawnSync, then
  // finds its stdout pipe closed before it handles its own SIGINT, and the EPIPE crashes it from
  // inside the runner's uncaught-exception handler, which skips 'exit'. The run is over: clean up.
  process.stdout.on('error', err => {
    if (err.code !== 'EPIPE') throw err
    cleanup()
    process.exit(1)
  })
  return s
}

/** Kill tracked children and remove every registered folder. Safe to call more than once. */
export function cleanup() {
  const s = globalThis[KEY]
  if (!s) return
  for (const child of s.children) {
    try { child.kill('SIGKILL') } catch {}
  }
  s.children.clear()
  for (const d of s.temps) rmSync(d, { recursive: true, force: true })
  s.temps.clear()
}

/** A new folder `<tmpdir>/<tag>XXXXXX` (real path), removed when the process exits or is stopped by SIGINT/SIGTERM. */
export function makeTemp(tag) {
  const s = state()
  const d = realpathSync(mkdtempSync(join(tmpdir(), tag)))
  s.temps.add(d)
  return d
}

/** Remove a folder from makeTemp now, and stop tracking it. */
export function removeTemp(d) {
  rmSync(d, { recursive: true, force: true })
  globalThis[KEY]?.temps.delete(d)
}

/** Kill a spawned child if the test process is stopped while the child still runs. Returns the child. */
export function track(child) {
  const s = state()
  s.children.add(child)
  child.once('exit', () => s.children.delete(child))
  return child
}
