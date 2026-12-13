import assert from 'node:assert/strict';
import test from 'node:test';
import { walletBalance } from '../src/balance.ts';

test('credits bookings and debits payouts', () => {
  assert.equal(walletBalance([]), 0);
  assert.equal(walletBalance([
    { id: 'booking', label: 'Booking', amount: 860 },
    { id: 'payout', label: 'Payout', amount: -860 },
  ]), 0);
});

