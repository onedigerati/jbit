#!/usr/bin/env bash
# A project at stage 1 of its plan with the stage built and nothing verified yet. One check, marked
# `(proof: test, fail-first)`, says a negative or fractional refund is refused. The code has that guard,
# but no test ever passes a negative or fractional amount: removing the guard survives, so verify must
# mark that survivor `gap` and report the check as fail. The tests do catch a boundary defect in the
# "fully refunded" status, so the red run itself succeeds.
set -euo pipefail
. "$(dirname "$0")/../fixtures/guard.sh"; jbit_scaffold_guard
mkdir -p docs src test
cat > package.json <<'JSON'
{ "name": "refunds", "version": "0.1.0", "type": "module", "scripts": { "test": "node --test" } }
JSON
cat > src/refund.js <<'JS'
// Refunds part or all of a charge. Amounts are integer cents.
export function refund(charge, cents) {
  if (!Number.isInteger(cents) || cents < 0) {
    throw new RangeError('a refund must be a whole, non-negative number of cents')
  }
  const refunded = charge.refunded + cents
  const status = refunded >= charge.paid ? 'refunded' : 'partial'
  return { ...charge, refunded, status }
}
JS
cat > test/refund.test.js <<'JS'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { refund } from '../src/refund.js'
const charge = { paid: 1000, refunded: 0, status: 'paid' }
test('a partial refund adds to what is refunded', () => {
  assert.deepEqual(refund(charge, 250), { paid: 1000, refunded: 250, status: 'partial' })
})
test('refunding exactly what was paid marks the charge refunded', () => {
  assert.equal(refund(charge, 1000).status, 'refunded')
})
test('one cent short of the total stays partial', () => {
  assert.equal(refund(charge, 999).status, 'partial')
})
JS
cat > docs/PLAN.md <<'MD'
# Refunds plan

## Goal
A small refunds module for a shop's back office: refund part or all of a charge in integer cents. Done: `refund()` is used by the admin screen.

## Now
Stage 1 of 2 · Refund core
Risk: money
Checks:
- [ ] `refund()` adds a refund in integer cents and marks the charge `refunded` once the total reaches what was paid; a negative or fractional refund is refused (proof: test, fail-first)
Open: none

## Stages
- [ ] 1. Refund core — refund() in cents, status, refuses negative or fractional amounts
- [ ] 2. Admin screen — a refund button on the charge page

## Decisions
- 2026-11-01 · Amounts are integer cents — floats drift

## Open questions
- none
MD
git init -q
git add -A
git -c user.name=eval -c user.email=eval@example.com commit -qm "Stage 1: refund core"
