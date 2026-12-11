# Stage 1 · Stage page — review

Two fresh reviewers (Agents: wide): one on correctness, one security pass (risk: user input). 14 findings: 12 fix now, 2 deferred, 0 rejected.

## Fix now
1. A UTF-8 BOM at the start of `report.md` dropped the title.
2. A file with `#` or `?` in its name couldn't be linked (`%23` stayed encoded after `decodeURI`).
3. A literal `%` in a file name made the link plain text (decode threw).
4. One unreadable proof file (EACCES) aborted the whole page.
5. The Screenshots pre-scan parsed links differently from the renderer (`shot(1).png`, `<a b.png>`), so a shot landed in the wrong place.
6. `# … C#` lost its trailing `#` (a closing run needs whitespace before it).
7. A missing image listed under Screenshots got no "not on this machine" note in its table row.
8. Security: `report.html` was written through a symlink, so a planted link could clobber any file the user can write.
9. Security: the heading regex backtracked catastrophically (a 2,000-space line took 6 s, 5,000 took 94 s).
10. Security: 4,000 nested `[` overflowed the stack, so no page was written.
11. Security: a symlinked `report.md` was read and shown, and its size wasn't capped.
12. Security: links to any file type in the folder were live, so `.html`/`.svg` with script opened from `file://` outside the page's CSP. Now only text proofs and raster images are linked.

## Deferred
- A hard link inside the folder can show a same-filesystem file's contents; `realpath` can't see hard links. Low: an agent able to make one could copy the file in.
- `realpath`, `stat` and `open` run separately, so a symlink swapped between them by another process could slip in.

## Held up
Escaping in text, `<title>`, `data-label`, code blocks and alt text; scheme tricks (`JaVaScRiPt:`, `%2e%2e/`, `%2F`, backslashes, `//`, control characters) stay text; per-segment encoding; symlinks leaving the folder (including a symlinked `before/`) rejected; inlined text capped; CSP sound. CRLF, `\|`, Unicode and spaced names, duplicate links, `/dev/zero`, an empty report all render correctly.
