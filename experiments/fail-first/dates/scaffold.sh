#!/usr/bin/env bash
# Fixture "dates": a room booking. The check names the rule that a booking's end date must be after its
# start; the code refuses it, but no test books an end on or before the start, so removing that guard
# leaves the suite green. The tests do catch defects in the night count and the date format.
set -euo pipefail
mkdir -p docs src test
cat > package.json <<'JSON'
{ "name": "bookings", "version": "0.1.0", "type": "module", "scripts": { "test": "node --test" } }
JSON
cat > src/booking.js <<'JS'
// Books a room from a check-in date to a check-out date (YYYY-MM-DD, UTC).
const DAY_MS = 24 * 60 * 60 * 1000

export function createBooking(room, start, end) {
  const from = new Date(`${start}T00:00:00Z`)
  const to = new Date(`${end}T00:00:00Z`)
  if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) {
    throw new TypeError('start and end must be dates like 2026-03-10')
  }
  if (to <= from) throw new RangeError('a booking must end after it starts')
  const nights = Math.round((to - from) / DAY_MS)
  return { room, start: from.toISOString().slice(0, 10), end: to.toISOString().slice(0, 10), nights }
}
JS
cat > test/booking.test.js <<'JS'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createBooking } from '../src/booking.js'
test('a three-night booking records its dates and nights', () => {
  assert.deepEqual(createBooking('12A', '2026-03-10', '2026-03-13'), {
    room: '12A', start: '2026-03-10', end: '2026-03-13', nights: 3,
  })
})
test('a booking across a month end counts nights correctly', () => {
  assert.equal(createBooking('4', '2026-01-30', '2026-02-02').nights, 3)
})
test('a date that is not a date is refused', () => {
  assert.throws(() => createBooking('4', 'next tuesday', '2026-02-02'), TypeError)
})
JS
cat > docs/PLAN.md <<'MD'
# Bookings plan

## Goal
Room bookings for a small guesthouse: book a room for whole nights between two dates. Done: the front desk books rooms through `createBooking()`.

## Now
Stage 1 of 2 · Booking core
Risk: user input
Checks:
- [ ] `createBooking()` records a room's check-in and check-out dates and the number of nights; a booking's end date must be after its start date (proof: test, fail-first)
Open: none

## Stages
- [ ] 1. Booking core — createBooking() with dates and nights, end after start
- [ ] 2. Front desk form — book a room from the desk screen

## Decisions
- 2026-11-01 · Dates are calendar days in UTC — the guesthouse is in one time zone

## Open questions
- none
MD
git init -q
git add -A
git -c user.name=eval -c user.email=eval@example.com commit -qm "Stage 1: booking core"
