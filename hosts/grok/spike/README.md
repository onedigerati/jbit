# Grok Build spike fixtures (2026-12-20)

Real hook payloads from `grok` 2.0.25 (model `grok-4.7`, Free plan, headless `-p`), captured by a throwaway probe plugin. Spike only, not shipped. Findings are in [docs/research/grok-spike-2026-12.md](../../../docs/research/grok-spike-2026-12.md).

## How they were produced

- **Probe plugin** (kept in the scratchpad, not in the repo): `.claude-plugin/plugin.json` (`name: jbitprobe`), one skill `skills/probe-skill/SKILL.md`, and `hooks/hooks.json` with one `type: command` group per event, each `node "${CLAUDE_PLUGIN_ROOT}/hook.mjs" <Event>`. Extra handlers: `SessionStart` via `${GROK_PLUGIN_ROOT}` and via `node ./hook.mjs` (the relative one never ran), and a second `PreToolUse` handler with `failClosed: true, timeout: 2`. `hook.mjs` appends `{tag, argv, cwd, env (GROK_*/CLAUDE_*/CURSOR_*), payload}` to a log, then acts on a mode file (inject `additionalContext` or plain stdout, deny when the tool input holds `DENYME`, block `Stop` N times, hang, crash).
- **Install:** `grok plugin install <probe-plugin> --trust` (copies to `$HOME/.grok/installed-plugins/probe-plugin-<hash>/` and adds `enabled = ["jbitprobe"]` to `$HOME/.grok/config.toml`).
- **Runs:** each from a scratch git project, `env -i HOME=<throwaway> PATH=<node>:… grok -p "<prompt>" --output-format json --max-turns N [--always-approve] [--trust]`.

Every run the note cites is listed; fixtures come from r03, r05, r06, r08 and r09.

| Run | Prompt (short) | Flags |
|---|---|---|
| r01 | "Reply with exactly: PONG" (no `env -i`: hooks inherited the caller's env) | `--max-turns 2` |
| r02 | as r03, but `node` was missing from PATH: every hook crashed (exit 127), and the `failClosed` one denied each call | `--max-turns 8 --always-approve` |
| r03 | echo DENYME; echo hello; create notes.txt; edit it; list NONCE- strings | `--max-turns 8 --always-approve` |
| r04 | as r05, but the probe denied any input holding DENYME, so the `spawn_subagent` call itself was denied | `--max-turns 6 --always-approve` |
| r05 | spawn one general-purpose subagent that runs echo DENYME then echo sub-ok | `--max-turns 6 --always-approve` |
| r06 | "Reply with exactly: OK", `Stop` hook blocks up to 12 times | `--max-turns 15` |
| r07 | "Run the shell command: echo hi . Then reply DONE.", the `failClosed` handler (timeout 2 s) hanging, Stop blocking up to 12 times | `--max-turns 3 --always-approve` |
| r08 | use your skills to find the probe/claude skill words | `--max-turns 4 --always-approve` |
| r09 | "Reply with exactly: PONG" in a project with `.claude/settings.json` hooks | `--max-turns 1 --trust` |
| r10 | "Reply with exactly: PONG", same project (still trusted from r09), with `GROK_CLAUDE_HOOKS_ENABLED=false` | `--max-turns 1` |

## Files

Each file is `{ "_spike": { run, hookTag, note, hookCwd, env }, "payload": <stdin JSON> }`.

| File | Event | Run |
|---|---|---|
| `SessionStart.json` | parent session start (`source: new`) | r03 |
| `SessionStart-claude-settings.json` | same event from a project `.claude/settings.json` hook | r09 |
| `UserPromptSubmit.json` | the `-p` prompt | r03 |
| `UserPromptSubmit-subagent.json` | the subagent's prompt (observe-only) | r05 |
| `PreToolUse-shell.json` | `run_terminal_command` `echo DENYME` (denied) | r03 |
| `PreToolUse-write.json` | `write` (new file) | r03 |
| `PreToolUse-edit.json` | `search_replace` | r03 |
| `PreToolUse-read.json` | `read_file` of a SKILL.md | r08 |
| `PreToolUse-spawn.json` | `spawn_subagent` | r05 |
| `PreToolUse-shell-in-subagent.json` | `run_terminal_command` inside the subagent (denied) | r05 |
| `PostToolUse-shell.json`, `-write.json`, `-edit.json` | after each tool | r03 |
| `PostToolUse-spawn.json` | after the subagent returned | r05 |
| `Stop.json` | first genuine turn end (`reason: end_turn`) | r06 |
| `Stop-continuation.json` | turn end after a hook block (`stopHookActive: true`) | r06 |
| `Stop-shutdown.json` | the extra session-end `Stop` (`reason: shutdown`) | r06 |
| `SubagentStart.json`, `SubagentStop.json` | general-purpose subagent | r05 |
| `SessionEnd.json`, `SessionEnd-subagent.json` | parent and child session end | r03, r05 |

## Masking

- The throwaway home is `$HOME`, the scratchpad `$SCRATCH`, the user's home `~`; the project slug in transcript paths is `<slug>`.
- `env` keeps only the hook-relevant variables listed in `_spike.env`, including `GROK_AGENT_HOST_BACKEND` and `GROK_AGENT_HOST_RUN_KIND`. The first run showed that hooks inherit the launching process's whole environment, so later runs used `env -i`.
- Grok ids are replaced by stable placeholders. The same real id gets the same placeholder in every file, so the links stay visible.
  - Sessions are `session-parent-N` and `session-child-N`. A child's session id is also its `agent_id`/`subagentId`.
  - Prompt ids are `prompt-N`.
  - A tool-use id is `call-N-<i>\nfc-N_<i>`.
  - Numbers are global across the spike's runs, so they have gaps.
- No token, email, account or team id appears in any payload.
