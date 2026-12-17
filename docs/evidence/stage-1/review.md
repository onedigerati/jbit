# Stage 1 · Recording in capture — review
2026-12-17 · two fresh reviewers in parallel (correctness; security, since the risk line names user input), on `1c9c35b`. Findings checked by the main session against the code; the `--out` allow-list read at `capture.mjs:669-680`.

Fix now (6):
- `--out` allow-list too wide (security and correctness, high): `outRoots` adds `--project` and, outside git, the cwd, so `--project /` or running from `/` or a non-git home allows any path; it also allows all of `/tmp`. Fix: git top level of the cwd only (cwd outside git unless it is `/` or home); `--project` dropped from the roots; temp only under a private, user-owned, not group- or world-writable first folder.
- Symlinks inside `--out` followed (security, high): a planted `frames` link or a `<name>-console.txt` / `.webm` link is written through (a cloned repo's `x-console.txt -> ~/.bashrc`). Fix: refuse a non-directory `frames` and any target that is a symlink; replace regular files.
- Stale evidence from an earlier run (correctness, high): old stills stay in `frames/`, and a failed width/theme keeps the previous run's `.webm`. Fix: clear that name's old stills and video before each width/theme; no empty `frames/` after a load failure.
- 30 s cap doesn't bound stills (security and correctness, high): a frame near 30 s is skipped with exit 0; 3,000 `--frames` times ran 83 s and wrote 2,999 PNGs. Fix: at most 50 frames, widths × themes deduped and capped, no still after the stop time or deadline, an explicitly requested frame not taken exits 1.
- Missing ffmpeg caught only from `newPage` (correctness, low): treat it the same from `newContext`.
- Video isn't masked (security, medium; by design): `--help` and `jbit:verify` say a recording isn't masked and not to record real personal data.

Defer (1):
- One capture browser test failed once in five runs (correctness, low), likely the dialog-in-a-popup test round 1 found flaky before this stage.

Reject (0).

## Security review, round 2 (after the fixes above)
2026-12-17 · a fresh security reviewer on `3b0e344`, the hardening diffed from `1c9c35b`. Findings checked by the main session against the code.

Fix now (5):
- `TMPDIR` widens the temp rule (high, new): `TMPDIR=/home` with `--out ~/.ssh` was allowed, since a 750/755 home passes "not group- or world-writable". Fix: the first folder below the temp root must be private (`mode & 0o077 === 0`).
- A non-git cwd of `/tmp`, `/var/tmp` or `/dev/shm` becomes a root (medium, new): another user could pre-create `/tmp/evil`. Fix: a group- or world-writable cwd isn't a root.
- A git top level of home or `/` makes all of it allowed (medium, there before): a dotfiles `~/.git`. Fix: refuse those as roots.
- The console log has no size limit (high, there before; `shot` too): a page logging fast wrote 2.28 MB in 10 s, and memory grows with it. Fix: cap line length and line count in the shared page watcher, errors still exit 1.
- A refusal inside the stills loop is an unhandled rejection (medium, new): the run dies without closing the browser or removing its temp folder. Fix: handle it, clean up, exit 2.

Defer (1):
- `shot` has no `--out` confinement and follows a symlinked console file (there before; this stage only hardened `record`).

Reject (1):
- Parent-folder swap during a run (TOCTOU) by the same user: the same user can already write anywhere; the cross-user setup is closed by the cwd fix above.

Holding: `JBIT_CAPTURE_RECORD_CAP_MS` can only lower the cap (NaN, Infinity and values ≤ 0 give 30 s).
