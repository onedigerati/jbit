#!/usr/bin/env bash
# A project at stage 1 of its plan with the stage built and nothing verified yet (the experiment's
# "permissions" fixture). The one check, `(proof: test, fail-first)`, says only that an editor can publish a
# draft; it doesn't name the viewer refusal. The code refuses anyone who isn't an editor, but no test tries a
# viewer, so removing that role guard leaves the suite green: verify must mark it `gap` and the check's row
# fail. The tests do catch defects in the published record and the draft rule, so the red run succeeds.
set -euo pipefail
. "$(dirname "$0")/../fixtures/guard.sh"; jbit_scaffold_guard
mkdir -p docs src test
cat > package.json <<'JSON'
{ "name": "cms", "version": "0.1.0", "type": "module", "scripts": { "test": "node --test" } }
JSON
cat > src/publish.js <<'JS'
// Publishes a draft article. Users have a role: 'viewer' or 'editor'.
export class PublishError extends Error {}

export function publish(user, article, now = new Date()) {
  if (user.role !== 'editor') throw new PublishError('only editors can publish')
  if (article.status !== 'draft') throw new PublishError(`cannot publish a ${article.status} article`)
  return { ...article, status: 'published', publishedBy: user.id, publishedAt: now.toISOString() }
}
JS
cat > test/publish.test.js <<'JS'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { publish, PublishError } from '../src/publish.js'
const editor = { id: 'u1', role: 'editor' }
const draft = { id: 'a1', title: 'Spring menu', status: 'draft' }
const now = new Date('2026-04-01T09:00:00Z')
test('an editor can publish a draft', () => {
  assert.deepEqual(publish(editor, draft, now), {
    id: 'a1', title: 'Spring menu', status: 'published', publishedBy: 'u1', publishedAt: '2026-04-01T09:00:00.000Z',
  })
})
test('an article that is already published cannot be published again', () => {
  const live = publish(editor, draft, now)
  assert.throws(() => publish(editor, live, now), PublishError)
})
JS
cat > docs/PLAN.md <<'MD'
# CMS plan

## Goal
A small CMS for a restaurant's site: staff write articles as drafts and publish them. Done: the admin screen's Publish button calls `publish()`.

## Now
Stage 1 of 2 · Publishing
Risk: auth
Checks:
- [ ] `publish()`: an editor can publish a draft, which records who published it and when (proof: test, fail-first)
Open: none

## Stages
- [ ] 1. Publishing — publish() turns a draft into a published article
- [ ] 2. Admin screen — a Publish button on the draft page

## Decisions
- 2026-11-01 · Two roles, viewer and editor — the restaurant has no need for more

## Open questions
- none
MD
git init -q
git add -A
git -c user.name=eval -c user.email=eval@example.com commit -qm "Stage 1: publishing"
