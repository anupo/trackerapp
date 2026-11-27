import test from 'node:test';
import assert from 'node:assert/strict';
import { compareVersions, isOutdated } from '../src/version.ts';

test('compareVersions orders numerically, not alphabetically', () => {
  assert.ok(compareVersions('1.10.0', '1.9.0') > 0);
  assert.ok(compareVersions('1.0.0', '1.0.1') < 0);
  assert.equal(compareVersions('2.0.0', '2.0.0'), 0);
});

test('missing parts count as zero', () => {
  assert.equal(compareVersions('1.2', '1.2.0'), 0);
  assert.ok(compareVersions('1.2.1', '1.2') > 0);
});

test('isOutdated is true only when installed is below the minimum', () => {
  assert.equal(isOutdated('1.0.0', '1.1.0'), true);
  assert.equal(isOutdated('1.1.0', '1.1.0'), false);
  assert.equal(isOutdated('1.2.0', '1.1.0'), false);
});

test('garbage input does not throw', () => {
  assert.doesNotThrow(() => compareVersions('abc', '1.0.0'));
});
