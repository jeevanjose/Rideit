import assert from 'node:assert/strict';
import test from 'node:test';
import { matchRides } from '../src/match.ts';
import { formatRideTime, toRideTime } from '../src/time.ts';

const route = {
  id: '1', from: 'Kochi', to: 'Kozhikode', stops: ['Thrissur'],
  date: '2026-12-12', seats: 2, pickup: 'Edappally Metro', departure: '08:00',
};
const query = { from: route.from, to: route.to, date: route.date, count: 2 };

test('converts AM and PM without changing minutes at noon or midnight', () => {
  assert.equal(toRideTime('12', '07', 'AM'), '00:07');
  assert.equal(toRideTime('12', '07', 'PM'), '12:07');
  assert.equal(toRideTime('4', '35', 'PM'), '16:35');
  assert.equal(formatRideTime('00:07'), '12:07 AM');
  assert.equal(formatRideTime('12:07'), '12:07 PM');
  assert.equal(formatRideTime('16:35'), '4:35 PM');
});

test('direct routes score higher than intermediate pickups', () => {
  assert.equal(matchRides([route], query)[0].score, 100);
  const intermediate = matchRides([route], { ...query, from: 'Thrissur' })[0];
  assert.equal(intermediate.score, 94);
  assert.match(intermediate.pickup, /Thrissur/);
});

test('filters reversed routes, other dates, and insufficient seats', () => {
  assert.deepEqual(matchRides([route], { ...query, from: query.to, to: query.from }), []);
  assert.deepEqual(matchRides([route], { ...query, date: '2026-12-13' }), []);
  assert.deepEqual(matchRides([route], { ...query, count: 3 }), []);
});

