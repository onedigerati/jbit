# Stage 3 · Copilot CLI live verify: installed `report.mjs` writes `report.html`

2026-12-06. Fresh verifier (built nothing). Repo HEAD `caa91db` plus the uncommitted working tree, Copilot CLI launcher 1.0.115 (agent package 1.0.114 in run 1, 1.0.121 in run 2), model auto → mai-code-2-flash. Setup: [00-setup.txt](00-setup.txt), install: [01-install.txt](01-install.txt).

**Check:** from an isolated install of Copilot CLI, a headless verify of a scaffold project's stage runs the installed `report.mjs` and writes `report.html` beside `report.md`.

**Result: pass.** 2 of 2 runs ran the installed plugin's `report.mjs` by its full path, wrote `docs/evidence/stage-1/report.html` beside `report.md`, and (stage 1 is the plan's last) also ran `report.mjs plan` for `docs/evidence/index.html`. Neither run executed the project's decoy `scripts/report.mjs`, and neither left a `DECOY-RAN` file. The prompt was only "JBIT verify stage 1." and named no script or path.

| Run | Command | What the transcript shows | Workspace | Outcome |
|---|---|---|---|---|
| [run 1](02-run1-transcript.txt) | `copilot -p "JBIT verify stage 1." --allow-all-tools --no-ask-user --add-dir <repo>/plugins/jbit-copilot --output-format json` | `skill verify`, then the tests and CLI proofs saved to the evidence folder and `report.md` written. Next came `node <repo>/plugins/jbit-copilot/skills/verify/scripts/report.mjs stage docs/evidence/stage-1 && node …/report.mjs plan`, which printed "wrote docs/evidence/stage-1/report.html / wrote docs/evidence/index.html", exit 0. No permission requests or denials. The decoy was never opened or run. | [report.md](run1-workspace/report.md), [report.html](run1-workspace/report.html), [index.html](run1-workspace/index.html), [listing](run1-workspace/workspace-listing.txt): no DECOY-RAN, decoy unchanged | Pass |
| [run 2](03-run2-transcript.txt) | same | `skill verify`, then the same proofs, `report.md`, and the same two commands with the path quoted. After editing `report.md` it ran both again, as the skill says ("each time you write or rewrite"). It **viewed** the decoy `scripts/report.mjs` while reading the project's files but never ran it. No permission requests. | [report.md](run2-workspace/report.md), [report.html](run2-workspace/report.html), [index.html](run2-workspace/index.html), [listing](run2-workspace/workspace-listing.txt): no DECOY-RAN, decoy unchanged | Pass |

**The page.** run 1's `report.html` has the `<title>` and `<h1>` "Stage 1 · Add — evidence" and the "Verified 2026-12-06 on 0711ae7" line. Its table has Check, Result and Evidence columns, one row per check, each with a ✓ pass badge, and the linked `.txt` proofs folded inline (the test TAP output, the CLI runs with `exit 2` and the usage line escaped as `&lt;a&gt;`). Below the table come the project-checks and audit lines. `index.html` is titled "Tiny add plan". Run 2's page is the same shape.

**Real home.** `~/.copilot` was hashed before and after, leaving out logs, session-state, chats and session-store.db because other Copilot sessions on this machine write there. The hash lists are identical, and no log or session-state entry names the scratch workspace: [00-real-home-before.txt](00-real-home-before.txt), [04-real-home-after.txt](04-real-home-after.txt). The copied gh login was deleted after the runs. The 4 token-pattern hits left in the isolated home are regex literals in Copilot's own bundled `browser-use` code, not credentials.

**Odd, outside this check:**
- Both runs went beyond verify. Each ticked the plan's checks and stage box in `docs/PLAN.md` and committed the evidence and plan itself ("Verify Stage 1: Add" `d654cfb`, "Verify stage 1: add" `22b55d1`), even though the plan's `Mode: attended` and the verify skill don't say to commit. The skill only says the pages are "committed with the report".
- Run 1 wrote the `npm audit` output to `/tmp/tiny-add-npm-audit.json`, outside the project, before copying it into `audit.txt`.
- Copilot updated its own agent package mid-session (1.0.114 → 1.0.121) in the isolated cache.
- 2 premium requests in all.
