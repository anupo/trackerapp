import test from 'node:test';
import assert from 'node:assert/strict';
import { biometricLabel, LOCK_GRACE_MS, pickKind, shouldLock } from '../src/biometricLock.ts';

test('never locks when the setting is off', () => {
  assert.equal(shouldLock(false, null, 1000), false);
  assert.equal(shouldLock(false, 0, 10_000_000), false);
});

test('always locks on cold start when enabled', () => {
  assert.equal(shouldLock(true, null, 1000), true);
});

test('quick return from background stays unlocked', () => {
  assert.equal(shouldLock(true, 1000, 1000 + LOCK_GRACE_MS - 1), false);
});

test('locks after the grace period (boundary inclusive)', () => {
  assert.equal(shouldLock(true, 1000, 1000 + LOCK_GRACE_MS), true);
  assert.equal(shouldLock(true, 1000, 1000 + 5 * 60_000), true);
});

test('pickKind prefers face, then fingerprint, then iris', () => {
  assert.equal(pickKind([1, 2]), 'face');
  assert.equal(pickKind([1]), 'fingerprint');
  assert.equal(pickKind([3]), 'iris');
  assert.equal(pickKind([]), 'none');
});

test('labels per platform', () => {
  assert.equal(biometricLabel('face', 'ios'), 'Face ID');
  assert.equal(biometricLabel('face', 'android'), 'Face unlock');
  assert.equal(biometricLabel('fingerprint', 'ios'), 'Touch ID');
  assert.equal(biometricLabel('none', 'ios'), 'Device passcode');
});
