# Playwright dialogs

## Question

In Playwright (playwright-core, Node API, current releases), what happens to `alert`, `confirm`, `prompt` and `beforeunload` dialogs when the script registers no `page.on('dialog')` handler? What does `confirm()` return to page JS then? How does a handler change this, and what if it neither accepts nor dismisses? What does `Dialog` expose? What are the caveats for `beforeunload` and `page.close({ runBeforeUnload })`?

## Answer

- **No handler means auto-handled, never a hang.** If no `page.on('dialog')` or `browserContext.on('dialog')` listener is present, "all dialogs are automatically dismissed, except `beforeunload` dialogs, which are automatically accepted" (Page `dialog` event; the dialogs guide says the same). In the source, `DialogManager.dialogDidOpen` calls `dialog._close()` when no handler claims the dialog, and `_close()` accepts `beforeunload` and dismisses everything else.
- **What page JS sees when a dialog is auto-dismissed.** `alert()` returns. `confirm()` returns `false`, because a dismissed dialog counts as Cancel (MDN: OK is `true`, Cancel is `false`). `prompt()` returns `null` (MDN: entered text or `null`). A `beforeunload` dialog is accepted, so navigation and `page.goto()` go ahead. The docs never state these return values; they follow from dismiss meaning Cancel.
- **A handler takes over the whole job.** Once any listener is registered, auto-handling stops for every dialog, and the listener "must either `dialog.accept()` or `dialog.dismiss()` the dialog". Otherwise the page freezes waiting for the dialog and actions like `click` never finish. The step hangs until its own timeout. A listener that only logs, without settling the dialog, therefore causes a hang. Settling a dialog twice throws: "Cannot accept dialog which is already handled!" (and the same for dismiss).
- **The `Dialog` object.** `type()` returns `'alert' | 'beforeunload' | 'confirm' | 'prompt'`. `message()` returns the dialog text. `defaultValue()` returns the prompt's default value, or `''` for other types. `accept(promptText?)` fills `promptText` into a prompt and ignores it for other types. `dismiss()` cancels. `page()` (added in v1.34) returns the page that opened the dialog, or `null`. All the others date from before v1.9 and are stable.
- **`beforeunload`.** It is accepted automatically when there is no listener. With a listener, your code decides, and `dismiss()` cancels the navigation. `page.close()` defaults to `runBeforeUnload: false`, which skips unload handlers entirely. With `runBeforeUnload: true`, "a beforeunload dialog might be summoned and should be handled manually", and `close()` does not wait for the page to close, because the page may stay open.

## Sources

- https://playwright.dev/docs/dialogs (read 2026-12-11)
- https://playwright.dev/docs/api/class-dialog (read 2026-12-11)
- https://playwright.dev/docs/api/class-page, covering the `dialog` event and `page.close()` options (read 2026-12-11)
- https://raw.githubusercontent.com/microsoft/playwright/main/packages/playwright-core/src/server/dialog.ts, covering `dialogDidOpen`, `_close`, `_accept` and `_dismiss` (read 2026-12-11)
- https://developer.mozilla.org/en-US/docs/Web/API/Window/confirm, return value (read 2026-12-11)
- https://developer.mozilla.org/en-US/docs/Web/API/Window/prompt, return value (read 2026-12-11)

## Confidence

High for the auto-handling rules, the requirement that a handler settle each dialog, the hang, and the `Dialog` API: the docs and the source agree on all of them. Medium-high for the page-side return values (`confirm` gives `false`, `prompt` gives `null`). They follow from dismiss meaning Cancel and from MDN, but no Playwright doc states them, and no experiment was run.

## What it changes in the plan

- **Current behaviour is safe but silent.** `capture.mjs` registers no handler, so a step never hangs on a dialog. Every `confirm` is answered Cancel (`false`) and every `prompt` is answered `null`, and the evidence records none of it. A delete-with-confirm flow will quietly do nothing, and the capture could pass while proving the wrong thing.
- **Adding a handler changes the contract.** Once `capture.mjs` registers `page.on('dialog')` to log dialogs, the handler must call `accept()` or `dismiss()` on every dialog, `beforeunload` included. Otherwise the next step stalls until its timeout. Keep the default identical to today: dismiss, but accept `beforeunload`. Log `{ step, type, message, defaultValue, action }` to the evidence. Wrap the settle call in `.catch()` so a dialog that is already closed cannot crash the run.
- **The step option.** Proposed: `{"dialog": "accept" | "dismiss", "promptText"?: string}`, applied to the dialogs that step opens and then reset to the default. `promptText` matters only for a `prompt` dialog. A dialog with no instruction falls back to the default and is logged as such, so a reviewer can see a Cancel the script never asked for.
- **Leave close behaviour alone.** Keep `page.close()` / `browser.close()` without `runBeforeUnload`, which is the default `false`, so teardown never waits on a `beforeunload` dialog.
