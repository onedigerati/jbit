#!/usr/bin/env bash
# Fixture "parsing": a quantity parser for an order form. The check says only that a quantity like '12'
# parses to 12; the code also rejects anything that isn't digits, but no test passes such a string, so
# removing that guard leaves the suite green ('12abc' gives NaN, '' gives 0). The tests do catch defects
# in the parsed value, the trimming and the 999 cap.
set -euo pipefail
mkdir -p docs src test
cat > package.json <<'JSON'
{ "name": "order-form", "version": "0.1.0", "type": "module", "scripts": { "test": "node --test" } }
JSON
cat > src/quantity.js <<'JS'
// Parses the quantity a customer types on an order line.
export const MAX_QUANTITY = 999

export function parseQuantity(text) {
  const trimmed = String(text).trim()
  if (!/^\d+$/.test(trimmed)) throw new SyntaxError(`not a quantity: ${JSON.stringify(text)}`)
  const quantity = Number(trimmed)
  if (quantity > MAX_QUANTITY) throw new RangeError(`at most ${MAX_QUANTITY} per line`)
  return quantity
}
JS
cat > test/quantity.test.js <<'JS'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseQuantity } from '../src/quantity.js'
test("parses a quantity like '12' into 12", () => {
  assert.equal(parseQuantity('12'), 12)
})
test('ignores spaces around the number', () => {
  assert.equal(parseQuantity(' 7 '), 7)
})
test('accepts the largest quantity and refuses one more', () => {
  assert.equal(parseQuantity('999'), 999)
  assert.throws(() => parseQuantity('1000'), RangeError)
})
JS
cat > docs/PLAN.md <<'MD'
# Order form plan

## Goal
An order form for a print shop: customers type a quantity per line and see a price. Done: the form takes quantities through `parseQuantity()`.

## Now
Stage 1 of 2 · Quantity input
Risk: user input
Checks:
- [ ] `parseQuantity()` parses a quantity like '12' into 12 (proof: test, fail-first)
Open: none

## Stages
- [ ] 1. Quantity input — parseQuantity() for the order line
- [ ] 2. Line price — quantity times unit price on the form

## Decisions
- 2026-11-01 · At most 999 per line — larger runs are quoted by hand

## Open questions
- none
MD
git init -q
git add -A
git -c user.name=eval -c user.email=eval@example.com commit -qm "Stage 1: quantity input"
