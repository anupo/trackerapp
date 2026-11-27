import test from 'node:test';
import assert from 'node:assert/strict';
import { isPremium } from '../src/premium.js';

const now = 1_000_000;

test('free user is not premium', () => assert.equal(isPremium({ premium: 0 }, now), false));
test('null user is not premium', () => assert.equal(isPremium(null, now), false));
test('premium with no expiry is premium', () => assert.equal(isPremium({ premium: 1, premium_expires_at: null }, now), true));
test('premium before expiry is premium', () => assert.equal(isPremium({ premium: 1, premium_expires_at: now + 1 }, now), true));
test('premium after expiry is not premium', () => assert.equal(isPremium({ premium: 1, premium_expires_at: now - 1 }, now), false));
