import './helpers/env.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { etaChange, dayOf, formatDay } from '../src/eta.js';

test('same delivery day is not a change, even if the time differs', () => {
  assert.equal(etaChange('2026-11-27T10:00:00-05:00', '2026-11-27T20:00:00-05:00', 'America/New_York'), null);
});
test('detects later and earlier', () => {
  assert.deepEqual(etaChange('2026-11-27T20:00:00-05:00', '2026-11-29T20:00:00-05:00', 'America/New_York'), { direction: 'later', from: '2026-11-27', to: '2026-11-29' });
  assert.equal(etaChange('2026-11-29T20:00:00-05:00', '2026-11-27T20:00:00-05:00', 'America/New_York').direction, 'earlier');
});
test('uses the user timezone for the day boundary', () => {
  assert.equal(dayOf('2026-11-28T02:00:00Z', 'America/New_York'), '2026-11-27');
  assert.equal(dayOf('2026-11-28T02:00:00Z', 'UTC'), '2026-11-28');
});
test('timezone-less ETAs (UPS style) keep their calendar date', () => {
  assert.equal(dayOf('2026-11-27T00:00:00', 'America/Los_Angeles'), '2026-11-27');
});
test('missing ETA on either side is not a change', () => {
  assert.equal(etaChange(null, '2026-11-27T10:00:00Z'), null);
  assert.equal(etaChange('2026-11-27T10:00:00Z', null), null);
});
test('formatDay is readable', () => assert.match(formatDay('2026-11-28'), /Sat, Nov 28/));
