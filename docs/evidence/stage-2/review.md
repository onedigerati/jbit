# Stage 2 · Video in reports — review
2026-12-17 · two fresh reviewers in parallel (correctness; security, since the risk line names user input and the commit hook), on `1c9c35b`. Findings checked by the main session.

Fix now (2):
- Page and hook disagree on `#`/`?` (both reviewers, confirmed by running both): `[clip](b.mp4#t=2)` with `b.mp4` present passes the hook, but the page shows it as plain text with no player. Fix: `report.mjs` resolves the file without fragment or query, with the same containment checks; a video keeps `#t=` in its `src`.
- The "player renders" test's regex matches any later `<video` (correctness, nit): tighten it to the list item.

Defer (0). Already open: a symlinked `.webm` passes the hook's exists check but gets no player (the deferred symlink question from the HTML evidence report plan); this change doesn't make it worse.

Reject (2):
- The hook doesn't read raw `<video src>` in `report.md`: the page escapes raw HTML, so no player appears either; nothing is shown as evidence.
- The player is always `muted`: recordings from `capture.mjs record` have no audio.

Security, holding: names and link text escaped (quotes, `<`, percent-encoding, `javascript:`, `data:`, `//host`, backslashes, `before/../..`); a symlinked `.webm` to `/etc/hostname` refused by realpath; `media-src 'self'` no wider than the existing `img-src 'self'`, with scripts blocked; the hook counts every link form the page renders, bounded by the 500-link cap.
