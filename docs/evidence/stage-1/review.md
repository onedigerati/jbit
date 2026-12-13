# Stage 1 review

Two fresh reviewers in parallel: correctness and security, over b135f4f.

Fix now (4, fixed in `plugins/jbit/tests/docs.check.mjs`, each shown failing on planted bad input):
- The "only the guide goes into `_site`" test missed redirection, `touch`, `curl -o`, `tar -C`: now the build step's `run:` must be exactly `rm -rf _site` / `mkdir _site` / `cp docs/field-guide.html _site/index.html`, the only `run:`, with the upload step's own `path: _site`.
- The README test caught "download" only in the same sentence as "field guide": now no line naming the guide may say download, save or locally.
- Nothing kept the guide self-contained: new test, every `src`/`href` is https, a fragment, mailto: or data:.
- SHA pinning was checked for `pages.yml` only: now every workflow file.

Defer (to the plan's open questions):
- Google Fonts: every visitor's IP and User-Agent go to Google; self-hosting the fonts would end it.
- `main` has no branch protection and the `github-pages` environment no required reviewers; anyone who can push to `main` changes the public site.
- Commit author email shows a local machine name (`jonah@POIZen.localdomain`): a git config habit, not this change.

Reject:
- The upload-path regex was fragile: replaced by the step-scoped check above.
- The pin check ignores the `# vX` comment: cosmetic.
- No script injection, least-privilege tokens, SHAs match upstream tags, no credentials persisted, only `main` can deploy: confirmed clean.
