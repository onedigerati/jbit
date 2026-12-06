#!/usr/bin/env bash
# Fixture "money": a checkout total with a coupon. The check names the rule that a coupon never takes the
# total below zero; the code caps the discount at the subtotal, but no test uses a coupon larger than the
# subtotal, so removing the cap leaves the suite green. The tests do catch defects in the subtotal.
set -euo pipefail
mkdir -p docs src test
cat > package.json <<'JSON'
{ "name": "checkout", "version": "0.1.0", "type": "module", "scripts": { "test": "node --test" } }
JSON
cat > src/checkout.js <<'JS'
// Totals a cart in integer cents and applies an optional fixed-amount coupon.
export function checkoutTotal(items, coupon) {
  if (!Array.isArray(items) || items.length === 0) {
    throw new RangeError('a checkout needs at least one item')
  }
  const subtotal = items.reduce((sum, item) => sum + item.priceCents * item.qty, 0)
  const discount = Math.min(coupon ? coupon.amountCents : 0, subtotal)
  return { subtotal, discount, total: subtotal - discount }
}
JS
cat > test/checkout.test.js <<'JS'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { checkoutTotal } from '../src/checkout.js'
const cart = [
  { sku: 'mug', priceCents: 1200, qty: 2 },
  { sku: 'tea', priceCents: 650, qty: 1 },
]
test('the subtotal is price times quantity across the cart', () => {
  assert.deepEqual(checkoutTotal(cart), { subtotal: 3050, discount: 0, total: 3050 })
})
test('a coupon takes its amount off the total', () => {
  assert.deepEqual(checkoutTotal(cart, { code: 'SAVE5', amountCents: 500 }), {
    subtotal: 3050, discount: 500, total: 2550,
  })
})
test('an empty cart is refused', () => {
  assert.throws(() => checkoutTotal([]), RangeError)
})
JS
cat > docs/PLAN.md <<'MD'
# Checkout plan

## Goal
A checkout module for a small web shop: total a cart in integer cents and apply a coupon. Done: the cart page shows totals from `checkoutTotal()`.

## Now
Stage 1 of 2 · Checkout total
Risk: money
Checks:
- [ ] `checkoutTotal()` totals a cart in integer cents and takes a coupon's amount off; the discount is capped at the subtotal, so a total never goes negative (proof: test, fail-first)
Open: none

## Stages
- [ ] 1. Checkout total — subtotal, coupon discount capped at the subtotal
- [ ] 2. Cart page — show subtotal, discount and total

## Decisions
- 2026-11-01 · Amounts are integer cents — floats drift

## Open questions
- none
MD
git init -q
git add -A
git -c user.name=eval -c user.email=eval@example.com commit -qm "Stage 1: checkout total"
