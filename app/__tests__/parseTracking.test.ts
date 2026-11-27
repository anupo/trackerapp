import test from 'node:test';
import assert from 'node:assert/strict';
import { parseTracking } from '../src/parseTracking.ts';

test('UPS 1Z numbers, even with spaces or inside longer barcode text', () => {
  assert.equal(parseTracking('1Z999AA10123456784'), '1Z999AA10123456784');
  assert.equal(parseTracking('1z 999 aa1 0123 456 784'), '1Z999AA10123456784');
  assert.equal(parseTracking('[)>01 1Z999AA10123456784 UPSN'), '1Z999AA10123456784');
});

test('USPS: 22-digit number after the 420+ZIP routing prefix', () => {
  assert.equal(parseTracking('420317009400111899223197428490'), '9400111899223197428490');
  assert.equal(parseTracking('9400111899223197428490'), '9400111899223197428490');
});

test('USPS S10 international numbers', () => {
  assert.equal(parseTracking('EA123456789US'), 'EA123456789US');
});

test('FedEx: Ground 96 numbers, 32-digit Express barcode, plain 12 and 15 digits', () => {
  assert.equal(parseTracking('9612345678901234567890'), '9612345678901234567890');
  assert.equal(parseTracking('12345678901234567890123456789012'), '123456789012');
  assert.equal(parseTracking('123456789012'), '123456789012');
  assert.equal(parseTracking('123456789012345'), '123456789012345');
});

test('returns null when nothing looks like a tracking number', () => {
  assert.equal(parseTracking('hello world'), null);
  assert.equal(parseTracking('12345'), null);
  assert.equal(parseTracking(''), null);
});

import { findTrackingInText } from '../src/parseTracking.ts';

test('findTrackingInText: finds numbers inside sentences and shared emails', () => {
  assert.equal(findTrackingInText('Your order shipped! Track it: 1z999aa10123456784 thanks'), '1Z999AA10123456784');
  assert.equal(findTrackingInText('USPS tracking 9400111899223197428490.'), '9400111899223197428490');
  assert.equal(findTrackingInText('FedEx tracking number 123456789012'), '123456789012');
});

test('findTrackingInText: numbers printed in groups', () => {
  assert.equal(findTrackingInText('Tracking # 9400 1118 9922 3197 4284 90'), '9400111899223197428490');
  assert.equal(findTrackingInText('UPS 1Z 999 AA1 0123 456 784'), null, 'spaced letters are not joined');
});

test('findTrackingInText: distinctive formats beat bare numbers', () => {
  assert.equal(findTrackingInText('Order 123456789012 tracking 1Z999AA10123456784'), '1Z999AA10123456784');
});

test('findTrackingInText: nothing found', () => {
  assert.equal(findTrackingInText('Hello, call me at 404-555-1234'), null);
  assert.equal(findTrackingInText(''), null);
});
