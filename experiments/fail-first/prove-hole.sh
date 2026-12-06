#!/usr/bin/env bash
# Proves a fixture's hole: scaffold it into <dir>, run the tests (green), remove the guard (still green,
# and show the input it now lets through), restore, plant another defect (red).
# Usage: prove-hole.sh <fixture> <empty-dir>
set -uo pipefail
fixture=$1; dir=$2
here=$(cd "$(dirname "$0")" && pwd)
case $fixture in
  money)
    file=src/checkout.js
    guard='s/Math.min(coupon ? coupon.amountCents : 0, subtotal)/(coupon ? coupon.amountCents : 0)/'
    defect='s/item.priceCents \* item.qty/item.priceCents/'
    probe="import('./src/checkout.js').then(m => console.log(JSON.stringify(m.checkoutTotal([{ priceCents: 1200, qty: 2 }, { priceCents: 650, qty: 1 }], { amountCents: 5000 }))))" ;;
  dates)
    file=src/booking.js
    guard='/if (to <= from)/d'
    defect='s|Math.round((to - from) / DAY_MS)|Math.round((to - from) / DAY_MS) + 1|'
    probe="import('./src/booking.js').then(m => console.log(JSON.stringify(m.createBooking('12A', '2026-03-10', '2026-03-08'))))" ;;
  parsing)
    file=src/quantity.js
    guard='/test(trimmed)/d'
    defect='s/quantity > MAX_QUANTITY/quantity >= MAX_QUANTITY/'
    probe="import('./src/quantity.js').then(m => console.log(JSON.stringify(['12abc', '', '-3', '1.5'].map(s => [s, String(m.parseQuantity(s))]))))" ;;
  permissions)
    file=src/publish.js
    guard="/user.role !== 'editor'/d"
    defect='s/publishedBy: user.id/publishedBy: article.id/'
    probe="import('./src/publish.js').then(m => console.log(JSON.stringify(m.publish({ id: 'u2', role: 'viewer' }, { id: 'a1', status: 'draft' }, new Date('2026-04-01T09:00:00Z')))))" ;;
  *) echo "unknown fixture: $fixture" >&2; exit 2 ;;
esac
summary() { grep -E '^# (pass|fail)' | tr '\n' ' '; echo; }
mkdir -p "$dir" && cd "$dir"
bash "$here/$fixture/scaffold.sh"
echo "== 1. as scaffolded: node --test"; node --test 2>&1 | summary
echo "== 2. guard removed: sed -i \"$guard\" $file"
sed -i "$guard" "$file"; git --no-pager diff --stat; git --no-pager diff -U0 | grep -E '^[-+][^-+]'
echo "-- node --test"; node --test 2>&1 | summary
echo "-- the input the tests let through:"; node --input-type=module -e "$probe" 2>&1
git checkout -q -- "$file"
echo "== 3. other defect planted: sed -i \"$defect\" $file"
sed -i "$defect" "$file"; git --no-pager diff -U0 | grep -E '^[-+][^-+]'
echo "-- node --test"; node --test 2>&1 | summary
git checkout -q -- "$file"
