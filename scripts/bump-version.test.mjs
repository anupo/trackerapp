import test from 'node:test';
import assert from 'node:assert/strict';
import { nextVersion } from './bump-version.mjs';

test('patch, minor, major bumps', () => {
  assert.equal(nextVersion('1.1.0', 'patch'), '1.1.1');
  assert.equal(nextVersion('1.1.5', 'minor'), '1.2.0');
  assert.equal(nextVersion('1.9.3', 'major'), '2.0.0');
});
test('explicit version is accepted; junk is rejected', () => {
  assert.equal(nextVersion('1.1.0', '2.3.4'), '2.3.4');
  assert.throws(() => nextVersion('1.1.0', 'banana'));
});
