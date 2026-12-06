// Refund in whole cents: requested amount, capped at what was paid.
function refundCents(paidCents, requestedCents) {
  if (!Number.isInteger(paidCents) || !Number.isInteger(requestedCents)) {
    throw new TypeError('amounts must be whole cents');
  }
  if (paidCents < 0 || requestedCents < 0) {
    throw new RangeError('amounts must not be negative');
  }
  if (requestedCents > paidCents) {
    return paidCents;
  }
  return requestedCents;
}

module.exports = { refundCents };
