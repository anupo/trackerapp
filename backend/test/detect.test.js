import './helpers/env.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { detectCarrier, normalizeNumber } from '../src/carriers/index.js';

test('detects UPS 1Z numbers', () => {
  assert.equal(detectCarrier('1Z999AA10123456784'), 'ups');
  assert.equal(detectCarrier('1z 999 aa1 0123 456 784'), 'ups');
});

test('detects USPS numbers (22 digit, 20 digit and S10)', () => {
  assert.equal(detectCarrier('9400111899223197428490'), 'usps');
  assert.equal(detectCarrier('92055901755477000006364207'), 'usps');
  assert.equal(detectCarrier('EA123456789US'), 'usps');
});

test('detects FedEx numbers (12, 15 and 96-prefixed 22 digit)', () => {
  assert.equal(detectCarrier('123456789012'), 'fedex');
  assert.equal(detectCarrier('123456789012345'), 'fedex');
  assert.equal(detectCarrier('9612345678901234567890'), 'fedex');
});

test('returns null for junk', () => {
  assert.equal(detectCarrier('hello'), null);
  assert.equal(detectCarrier(''), null);
  assert.equal(detectCarrier(undefined), null);
});

test('normalizeNumber strips spaces and dashes and uppercases', () => {
  assert.equal(normalizeNumber(' 1z-999 aa1 '), '1Z999AA1');
});
