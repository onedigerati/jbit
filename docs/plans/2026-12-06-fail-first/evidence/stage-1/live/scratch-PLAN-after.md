# Refunds plan

## Goal
Customers can be refunded up to what they paid, in whole cents.

## Baseline
2026-12-06 · tests: 0 (`node --test`)

## Now
Stage 1 of 1 · Refund amount
Risk: money
Checks:
- [x] `refundCents(paid, requested)` returns the requested cents, capped at the paid amount, and throws on negative or fractional amounts (proof: test, fail-first)
Open: none
Mode: attended
Agents: lean

## Stages
- [ ] 1. Refund amount — `refund.js` with tests at the boundaries

## Decisions
- 2026-12-06 · Amounts are integer cents, never floats.

## Open questions
None.
