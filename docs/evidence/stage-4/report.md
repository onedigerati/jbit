# Stage 4 · Release on five hosts — evidence
Verified 2026-12-21 on f32834d plus the stage's uncommitted work. Written by the PM from the verifier's returned table (the verifier agent, which built none of this, doesn't write the report).

| Check | Result | Evidence |
|---|---|---|
| Version 2.5.0 is in `plugins/jbit`, the four generated packages (`jbit-codex`, `jbit-copilot`, `jbit-antigravity`, `jbit-grok`), the marketplace and the field guide, with no 2.4.0 left in them, and the drift check is up to date on four hosts (proof: command) | pass | [version-grep.txt](version-grep.txt) · [no-2.4.0.txt](no-2.4.0.txt) · [drift-check.txt](drift-check.txt): 2.5.0 in all 11 places; no 2.4.0 in them or `plugins/`; codex, copilot, antigravity and grok up to date |
| The field guide lists Grok Build beside Claude Code, Copilot, Codex and Antigravity, with its install by path, and the page renders it (proof: run the product, a screenshot of the field guide) | pass | ![hosts paragraph at 1280](field-guide-hosts-1280-light.png) ![hosts paragraph at 390](field-guide-hosts-390-light.png) ![header at 1280](field-guide-header-1280-light.png) ![header at 390](field-guide-header-390-light.png) · [capture-hosts.txt](capture-hosts.txt) · [capture-header.txt](capture-header.txt) · [hosts-facts.txt](hosts-facts.txt): rendered in Chromium, no console errors; the hosts paragraph names all five with `grok plugin install <path-to-repo>/plugins/jbit-grok --trust`, readable at 390 and 1280; header reads JBIT 2.5.0; facts match README |
| `grok plugin validate` passes on the 2.5.0 `plugins/jbit-grok`, and the suite, docs check, host tests, parity and validate are green (proof: test; `grok plugin validate` is a run of the product, with no model call) | pass | [grok-validate.txt](grok-validate.txt) · [plugin-test.txt](plugin-test.txt) · [docs-check.txt](docs-check.txt) · [host-tests.txt](host-tests.txt) · [validate.txt](validate.txt): "Plugin manifest is valid", 2.5.0; suite 656/656, docs check 76/76, host and parity 367/367, validate passed |

## Notes
- At 390 the commands table above the new paragraph runs off the right edge (older layout, not this stage's change).
- Risk none (version and docs): no review required.
