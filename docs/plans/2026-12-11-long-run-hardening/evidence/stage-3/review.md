# Stage 3 review: Dialogs in capture

Reviewer: a fresh agent that wrote none of the change, run with `jbit:review` over the uncommitted diff (`capture.mjs`, `capture.check.mjs`, verify `SKILL.md`, `docs.check.mjs`). The lenses were correctness against the plan and the 2026-12-11 (pm) dialog decisions plus `docs/research/playwright-dialogs-2026-12.md`, the tests, and security (risk: user input). The parent had already launched this agent as the fresh reviewer, so it did the review itself and spawned no further reviewers. That means one reviewer, where `Agents: wide` calls for two.

How it was checked: I read the diff and the code around it (`shot`, `runStep`, `redact`, report.mjs escaping) and ran `capture.check.mjs` (53 pass, 0 fail, 13 skipped: no Playwright) and `docs.check.mjs` (72 pass). I reproduced findings 1 and 2 with `node` against the real script. No browser run was possible.

Counts: fix now 3, defer 3, reject 5.

## Fix now

1. **`promptText` leaks in usage errors.** `capture.mjs:533` (dialog-alone error) and `capture.mjs:535` (the "exactly one of" error) print `JSON.stringify(s)`, which includes `promptText`. Scenario: a steps file holds `[{"dialog":"accept","promptText":"hunter2"}]`, and stderr prints `... not alone: {"dialog":"accept","promptText":"hunter2"}`. A verifier that saves the output to evidence commits the secret, against the decision "promptText is never logged". The same path already leaks a `fill` step's `value`. Fix: print the step with `promptText` (and `value`) replaced, and add a test.
2. **`redact` eats the closing quote of a dialog message that ends in a URL query.** `capture.mjs:604`, where `note()` runs `redact()` on the already quoted line, and `redact`'s query class `[^\s#)]*` takes in the `"`. Scenario: the message `see https://h/p?t=s` is logged as `[dialog] alert "see https://h/p?t=[masked] -> dismissed (default) at load` (reproduced). The line no longer matches the format in the help or the decision. Fix: redact the message before `JSON.stringify`, or keep `"` out of `redact`'s classes, and add a test.
3. **The prompt-secret test is weak.** `capture.check.mjs:1042` only rejects `Ada"` or `"Ada`, so a leak written as `with Ada ->` or `promptText=Ada` passes. Fix: assert `doesNotMatch(log + r.out, /Ada/)`. The log holds no page text, so a match there could only be a leak.

## Defer (to open questions)

4. **Popup dialogs are not logged.** `onDialogs` is attached only to the first page (`capture.mjs:604`). Scenario: a step opens `window.open` and the popup calls `confirm()`. Playwright auto-dismisses it (no hang), but no `[dialog]` line appears, so check 1's "every dialog" is not fully met. Use `context.on('dialog')` or `context.on('page')`.
5. **The browser tests never cover a dialog during load or after the steps.** The `/dialogs` fixture opens no dialog on load or from a timer, so the labels `at load` and `after steps`, and the listener being attached before `goto`, are proven only by the fake-page unit test. Add a `/dialog-on-load` route.
6. **Unknown step keys are accepted silently.** `readSteps` (`capture.mjs:526-548`) ignores them. Scenario: `{"click":"#del","dialgo":"accept"}` passes validation, and the confirm is quietly dismissed: the "proves the wrong thing" case the research note warns about. This is existing behaviour for all keys.

## Reject

- **Injection through the message.** `\p{Cc}\p{Cf}` and U+2028/2029 cover CR, LF, NEL, ESC and C1 CSI, bidi overrides and isolates, ZWSP and BOM. `JSON.stringify` escapes quotes and backslashes, so a forged `" -> accepted` stays inside the quotes. The leftover `[31m` after ESC is removed is inert. `report.html` shows `.txt` proof escaped in `<pre>`, and `report.md` inline text goes through `escapeHtml`.
- **Hang risk.** The settle runs first, and every read, lookup and log call is wrapped. A failed accept falls back to dismiss, and both are `.catch`ed. Nested dialogs and dialogs during load are each their own event. Teardown keeps `runBeforeUnload: false`. A step-dismissed `beforeunload` on `goto` is bounded by `--timeout`.
- **The cut at 200 counts UTF-16 units, so it can split a surrogate pair.** `JSON.stringify` writes a lone surrogate as `\udXXX`, which is harmless.
- **The research note suggested logging `defaultValue`.** The later (pm) decision fixed the log format without it. That is a deliberate choice.
- **A dialog that a step's click opens asynchronously (after a fetch) gets the next step's action or the default.** This matches the decision ("while that step runs") and the help text.
