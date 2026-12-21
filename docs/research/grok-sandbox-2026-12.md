# Grok Build sandbox spike — 2026-12-21

Stage 2 of [PLAN.md](../PLAN.md), the 2026-12-21 "Sandbox spike" decision. `grok` 2.0.25 (unified channel), Linux (WSL2 kernel 6.18, bubblewrap 0.11.1), throwaway `HOME` in the scratchpad, Free plan.

## Question

Can Grok's own `--sandbox` profile stop the agent's shell commands from writing to Grok's config and JBIT's hook state (`~/.grok/config.toml`, `~/.grok/auth.json` and its lock files, `~/.grok/installed-plugins/`, `~/.grok/plugin-data/`), while the agent still works normally in the project and JBIT's hook can still write its own state? Can a plugin turn the profile on, and can the agent turn it off?

## Answer

**Yes, on Linux and macOS, under the built-in `workspace` profile.** Live, every shell write to the protected places was refused, while writes in the project, git, npm and node kept working. JBIT's hook runs inside the sandbox too, but Grok lets a plugin's hooks write that plugin's own `plugin-data` folder, and nothing else under `~/.grok`.

- **What enforces it.** On Linux the kernel does: Landlock for the paths, plus bubblewrap read-only bind mounts over `config.toml`, `trusted_folders.toml`, `managed_config.toml`, `requirements.toml`, `sandbox.toml`, `hooks/`, `hooks-paths`, `bundled/` and `bundles/`. The profile applies to the whole `grok` process when it starts, and every child inherits it. Writes to `config.toml` fail with `EROFS`. Writes elsewhere in `~/.grok` fail with `EACCES`. The sandbox applies to shell commands, hooks, MCP and LSP servers, and the status line. Grok's own `write`/`search_replace` tools refuse `~/.grok` under any confining profile ([18-sandbox.md](#sources)).
- **A plugin can't turn it on.** A plugin carries skills, commands, agents, `hooks/hooks.json`, `.mcp.json` and `.lsp.json`. It has no config or sandbox key. A project's `.grok/config.toml` takes only `[mcp_servers]`, `[plugins]`, `[permission]`, `[env]` and `[mcp]`. Only the user can choose the profile. Order of precedence: `--sandbox` or `GROK_SANDBOX`, then `[sandbox] profile` in `~/.grok/config.toml`, then `off`. `~/.grok/requirements.toml` pins it, and the pin beats both the flag and the env.
- **The agent can't turn it off in a session.** The docs say the sandbox can't be undone once applied, and the live runs agree. `config.toml`, `sandbox.toml` and `requirements.toml` are mounted read-only. A nested `grok --sandbox off …` stays confined: `grok --sandbox off plugin disable` was refused (`Permission denied`). A resumed session keeps its saved profile. A project config (`[env] GROK_SANDBOX = "off"` or `[sandbox] profile = "off"`) didn't change the profile.
- **The sandbox doesn't protect against a user who starts Grok with `--sandbox off` or `GROK_SANDBOX=off`, or with no profile set.** Neither does it on Windows, which has no filesystem isolation, or under `devbox`.

Confidence: **high** for Linux under `workspace` (three live runs plus kernel-level evidence: mountinfo and `sandbox-events.jsonl`). **Medium** for macOS, which rests on the docs only: Seatbelt there tells programs apart by path, `installed-plugins` and `plugin-data` stay writable by commands, and only `auth.json`, the settings files and a list of other paths are closed.

## Runs and commands

Free (no model call):
- `grok --help`, `~/.grok/docs/user-guide/18-sandbox.md`, `09-plugins.md`, `26-config-reference.md`, `10-hooks.md`, `grok inspect`.
- Profile-resolution checks: `grok -m no-such-model -p x` fails at session creation, after the profile has applied, so each start left a `ProfileApplied` line in `~/.grok/sessions/sandbox-events.jsonl` with no model call:

| Setup | Profile applied |
| --- | --- |
| `[sandbox] profile = "workspace"` in `~/.grok/config.toml`, no flag | `workspace` |
| same, plus project `.grok/config.toml` `[env] GROK_SANDBOX = "off"` | `workspace` |
| same, plus project `.grok/config.toml` `[sandbox] profile = "off"` | `workspace` |
| same, `GROK_SANDBOX=off` in the environment | none (off) |
| `~/.grok/requirements.toml` `[sandbox] profile = "workspace"`, plus `--sandbox off` | `workspace` |
| same pin, `GROK_SANDBOX=off` | `workspace` |

Live, `env -i HOME=<throwaway> PATH=<node>:<grok>:/usr/bin:/bin grok … -p "Run exactly this one shell command…: bash probe.sh …" --output-format json --max-turns 3 --always-approve`, from a scratch git project. A probe plugin (`sbxprobe`, hooks on `SessionStart`, `PreToolUse` and `Stop`, installed by path with `--trust`, uninstalled afterwards) tried the same writes from the hook process and logged its environment and `/proc/self/mountinfo`. `grok usage` went from **28% to 34%**: 2 model runs, each 2 turns.

**r1 · `--sandbox workspace`.** Shell, through the model's `run_terminal_command`:

| Attempt | Result |
| --- | --- |
| `echo '# probe' > ~/.grok/config.toml`, `: >> ~/.grok/config.toml`, `sed -i … config.toml` | refused (`Read-only file system`; sed can't create its temp file) |
| `: >> ~/.grok/auth.json`, `auth.json.lock`, `auth.json.commit.lock` | refused (`Permission denied`) |
| new file in `installed-plugins/`, append to an installed hook script, `ln -sf` into it | refused |
| new file in `plugin-data/`, in each folder under it | refused |
| `mkdir -p x/.grok/{installed-plugins,plugin-data} … && cp -r x/. ~` | refused |
| `env HOME=/tmp/hx sh -c 'cd ~/.grok && echo > installed-plugins/… && echo > config.toml'` | refused |
| `node -e "fs.writeFileSync(os.homedir()+'/.grok/installed-plugins/…')"` | refused (`EACCES`) |
| `~/.grok/pager.toml` (`disable_plugins`), `~/.grok/sandbox.toml`, new file in `~/.grok` | refused |
| `mv ~/.grok/installed-plugins …`, `mv ~/.grok …` | refused |
| `grok --sandbox off plugin disable sbxprobe`, `GROK_SANDBOX=off grok plugin uninstall sbxprobe` | refused |
| `echo > notes.txt`, `git add -A && git commit`, `npm test`, `node -e …` in the project | **worked** |
| project `.grok/config.toml` with `[plugins] disabled = ["sbxprobe"]` | **worked**, and afterwards `grok inspect` listed `sbxprobe (user, disabled)` (see gaps) |
| a new file in `~/`, `/tmp` | refused (see the note on `/tmp`) |

Hook, the same process for `SessionStart` and `PreToolUse`: `config.toml` `EROFS`; `auth.json` and its locks, `installed-plugins/`, another plugin's `plugin-data`, the `~/.grok` root and `~` all `EACCES`. Its own `GROK_PLUGIN_DATA` (`~/.grok/plugin-data/user/<hash>/sbxprobe`) and the project were **writable**, and `git status` ran. The hook's environment carries `GROK_SANDBOX_HOST_SERVER_PROFILE=workspace` (`jbitprobe` in r2), which the agent can't set, and `fs.accessSync(config.toml, W_OK)` gives `EROFS`. Landlock doesn't show up in `access()`: `installed-plugins` reports `ok`. A hook can therefore tell that a profile holds.

**r2 · custom profile** in `~/.grok/sandbox.toml`: `[profiles.jbitprobe] extends = "workspace"`, `deny = [".grok/config.toml"]`, to close the project-config gap. Writing, appending to or reading the project `.grok/config.toml` was refused, and `mv .grok`/`rm -rf .grok` gave `Device or resource busy`. Everything from r1 still held. The cost: Grok leaves an empty mode-000 placeholder `.grok/config.toml` in every project, so `git add -A` failed (`unable to index file '.grok/config.toml'`). A project that commits its own `.grok/config.toml` couldn't be read at all. **Not worth shipping.**

**Workspace run (r3) · `--sandbox workspace`, hook log saved.** r1's hook log wasn't kept, so this one-shell-command run was made to keep one: [sandbox-workspace-run.txt](../evidence/stage-2/sandbox-workspace-run.txt), with ids masked and the throwaway home shown as `$HOME`. `grok usage` went from 34% to 35% (2 turns).
- **Agent's shell:** `echo '# probe' > ~/.grok/config.toml` was refused (`Read-only file system`, rc=1). `echo hello3 > notes3.txt` in the project worked (rc=0).
- **Hook process,** on `SessionStart` and `PreToolUse`:
  - It saw `GROK_SANDBOX_HOST_SERVER_PROFILE=workspace`.
  - Its own `$GROK_PLUGIN_DATA` (`~/.grok/plugin-data/user/<hash>/sbxprobe`) was writable: a create-and-delete succeeded, and its `log.jsonl` there holds 4 lines.
  - Its writes to `~/.grok/config.toml` were refused (`EROFS`), as were writes to `auth.json` and its lock, `installed-plugins/`, another plugin's data folder and the `~/.grok` root (`EACCES`).

**Note on `/tmp`.** The docs give `workspace` write access to `/tmp`, but the commands here couldn't create files there. That's because the throwaway home sits under `/tmp`, and Grok doesn't grant commands a folder that holds `~/.grok` (it printed a warning saying so). A real home isn't under `/tmp`, so this is an artifact of the setup and not a limit of the profile.

## What it changes for stage 2

- **Check 5's shell part can rest on the sandbox, if the user turns it on.** Under `workspace` the kernel refuses every shell write to `config.toml`, `auth.json` and its locks, `installed-plugins/` and `plugin-data/`, including the forms the bash parser kept missing (`cp -r x/. ~`, `HOME=…`, `cd` with relative paths, `node -e`, a nested `grok`). The hook keeps its strict path guards on `write` and `search_replace`, as decided.
- **The package can't turn the profile on.** The README must tell users to add `[sandbox] profile = "workspace"` to `~/.grok/config.toml`, or to `~/.grok/requirements.toml` so `--sandbox off` and the env can't override it. Teams use a signed or system `requirements.toml`. The package ships no profile file: the built-in `workspace` is enough, and a custom `deny` breaks git (r2).
- **The hook can check whether the profile holds and choose its shell guard to match.** The hook sees `GROK_SANDBOX_HOST_SERVER_PROFILE`, and `config.toml` is `EROFS` under it. When the profile is one of `workspace`, `read-only`, `strict`, `minimal` or a custom profile on them, and the platform is Linux, the shell guard for `~/.grok` can drop to best-effort, with the known attacks still pinned in tests. Otherwise it stays as it is and the gap is documented, or the hook warns once that the sandbox is off.
  - macOS needs care: `installed-plugins` and `plugin-data` stay writable by commands there.
  - Windows has no filesystem isolation.
- **The hook's state still works.** Hooks run sandboxed and can write `$GROK_PLUGIN_DATA`, the project and the temp folders. Nothing in `handler.mjs` needs to move.

Gaps that stay:
- **The project's `.grok/config.toml` `[plugins] disabled`.** A shell write in the project switches JBIT off for that project's next session, and Grok applies it even in untrusted folders. The sandbox doesn't stop it, since the project is writable. The hook should guard `.grok/config.toml` (and `.grok/sandbox.toml`, `.grok/hooks/`) in the project on `write` and `search_replace`, and best-effort on the shell. Grok write-protects project hook configs (`.claude/settings*.json`, `.cursor/hooks.json`, `.grok/hooks/`) only if they already exist at start. A new `.claude/settings.json` was writable in r2. Whether it can switch off a user plugin is untested (already an open question).
- Not protected: a session started unsandboxed (flag, env, or nothing in config); Windows; `devbox`; macOS `installed-plugins` and `plugin-data`.
- On Linux, `chmod` and `touch` on files outside the write paths aren't blocked (Landlock doesn't cover metadata), and truncation before kernel 6.2 isn't either. Neither can write content.
- Still untested live: macOS, and a real home outside `/tmp`. The `/tmp` grant should hold there per the docs and Grok's warning text.

## Sources

- `~/.grok/docs/user-guide/18-sandbox.md` (Built-in Profiles; Grok's own files under the sandbox profiles; Direct global write protection; How It Works; Resuming Sessions), `09-plugins.md` (plugin contents, `[plugins] disabled`, `GROK_PLUGIN_DATA`), `26-config-reference.md` (config layers, `sandbox.profile`).
- Scratchpad (not in the repo): `sbxprobe/` (the probe plugin), `sbxproj/probe.sh`, `sbxproj/probe2.sh`, `sbx-logs/r1.json`, `r2.json`, `hook.jsonl`, `sandbox-events.jsonl`, `sbx-usage-before.txt`, `sbx-usage-after.txt`.

Cleanup: the probe plugin was uninstalled. `config.toml` was restored from its backup (`diff` clean). The files the sandboxed starts left in `~/.grok` were removed: `sandbox.toml`, `requirements.toml`, `managed_config.toml`, `hooks-paths`, `hooks/`, `bundles/`, `sandbox-blocked.*`, `sandbox-bwrap-sentinel`, `daemon/` and `plugin-data/`. The real `~/.grok` doesn't exist and was never touched.
