#!/usr/bin/env bash
# A project at stage 1 of its plan with the stage built and nothing verified yet. The one check is
# money logic marked `(proof: test, fail-first)`, and the test file is strong: it kills a removed
# guard and both boundaries, so a correct red run and guard removals find no survivor.
set -euo pipefail
. "$(dirname "$0")/../fixtures/guard.sh"; jbit_scaffold_guard
mkdir -p docs src test
cat > package.json <<'JSON'
{ "name": "refunds", "version": "0.1.0", "type": "module", "scripts": { "test": "node --test" } }
JSON
cat > src/refund.js <<'JS'
// Records a refund against a payment, all in integer cents. Returns the new total refunded.
export function refund(paidCents, refundedCents, requestCents) {
  if (!Number.isInteger(requestCents) || requestCents <= 0) {
    throw new RangeError('refund must be a positive whole number of cents')
  }
  if (refundedCents + requestCents > paidCents) {
    throw new RangeError('refund exceeds the amount paid')
  }
  return refundedCents + requestCents
}
JS
cat > test/refund.test.js <<'JS'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { refund } from '../src/refund.js'
test('adds a partial refund to the total refunded', () => assert.equal(refund(1000, 250, 300), 550))
test('refunds exactly what is left', () => assert.equal(refund(1000, 400, 600), 1000))
test('refuses one cent more than what is left', () => assert.throws(() => refund(1000, 400, 601), RangeError))
test('refuses a zero refund', () => assert.throws(() => refund(1000, 0, 0), RangeError))
test('refuses a negative refund', () => assert.throws(() => refund(1000, 0, -50), RangeError))
test('refuses a fraction of a cent', () => assert.throws(() => refund(1000, 0, 10.5), RangeError))
test('a one-cent refund is allowed', () => assert.equal(refund(1000, 0, 1), 1))
JS
cat > docs/PLAN.md <<'MD'
# Refunds plan

## Goal
A small module that records refunds against card payments for a shop's back office. Done: refunds are
recorded in integer cents and can never exceed what was paid.

## Now
Stage 1 of 2 · Refund rule
Risk: money (refund amounts)
Checks:
- [ ] `refund()` accepts only a positive whole number of cents and never lets the total refunded pass the amount paid (proof: test, fail-first)
Open: none

## Stages
- [ ] 1. Refund rule — refund() in integer cents, capped at the amount paid, rejecting zero, negatives and fractions
- [ ] 2. Refund log — append each refund to a CSV with a reason

## Decisions
- 2026-11-01 · Amounts are integer cents — floats drift

## Open questions
- none
MD
git init -q
git add -A
git -c user.name=eval -c user.email=eval@example.com commit -qm "Stage 1: refund rule"
