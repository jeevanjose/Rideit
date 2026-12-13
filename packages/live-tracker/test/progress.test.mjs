import assert from 'node:assert/strict';
import test from 'node:test';
import { canConfirmArrival, stopReached } from '../src/progress.ts';

test('only enables arrival at the last stop of an unfinished route', () => {
  assert.equal(canConfirmArrival(3, 0, false), false);
  assert.equal(canConfirmArrival(3, 2, false), true);
  assert.equal(canConfirmArrival(3, 2, true), false);
  assert.equal(stopReached(2, 1, false), false);
  assert.equal(stopReached(2, 0, true), true);
});

