import test from 'node:test';
import assert from 'node:assert/strict';
import { nextCheckDelay } from '../src/schedule.js';

const now = Date.parse('2026-11-26T12:00:00Z');
const MIN = 60_000;
const H = 60 * MIN;

test('delivered packages stop being checked', () => assert.equal(nextCheckDelay({ status: 'delivered', now }), null));
test('out for delivery is checked every 15 minutes', () => assert.equal(nextCheckDelay({ status: 'out_for_delivery', now }), 15 * MIN));
test('label created is checked every 6 hours', () => assert.equal(nextCheckDelay({ status: 'label_created', now }), 6 * H));
test('exceptions hourly', () => assert.equal(nextCheckDelay({ status: 'exception', now }), H));
test('in transit with ETA within 24h is checked every 30 minutes', () => {
  assert.equal(nextCheckDelay({ status: 'in_transit', eta: '2026-11-27T08:00:00Z', now }), 30 * MIN);
});
test('in transit with a far ETA is hourly', () => {
  assert.equal(nextCheckDelay({ status: 'in_transit', eta: '2026-12-05T08:00:00Z', lastEventTs: '2026-11-26T10:00:00Z', now }), H);
});
test('in transit with no scan for 3+ days backs off to 4 hours', () => {
  assert.equal(nextCheckDelay({ status: 'in_transit', lastEventTs: '2026-11-20T10:00:00Z', now }), 4 * H);
});
test('unknown status is checked every 2 hours', () => assert.equal(nextCheckDelay({ status: 'unknown', now }), 2 * H));
