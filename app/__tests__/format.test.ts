import test from 'node:test';
import assert from 'node:assert/strict';
import { formatHour, stepHour, describeQuietHours, NOTIFY_LABELS } from '../src/format.ts';

test('formatHour covers midnight, noon and evening', () => {
  assert.equal(formatHour(0), '12 AM');
  assert.equal(formatHour(7), '7 AM');
  assert.equal(formatHour(12), '12 PM');
  assert.equal(formatHour(22), '10 PM');
});
test('stepHour wraps around the clock', () => {
  assert.equal(stepHour(23, 1), 0);
  assert.equal(stepHour(0, -1), 23);
  assert.equal(stepHour(5, 1), 6);
});
test('describeQuietHours', () => {
  assert.equal(describeQuietHours(22, 7), '10 PM to 7 AM');
  assert.equal(describeQuietHours(null, null), null);
  assert.equal(describeQuietHours(5, 5), null);
});
test('notification mode labels exist for every mode', () => {
  assert.deepEqual(Object.keys(NOTIFY_LABELS).sort(), ['all', 'important', 'off']);
});
