import './helpers/env.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseOrderEmail } from '../src/orders.js';

test('finds UPS, USPS and FedEx Ground numbers without needing context', () => {
  const r = parseOrderEmail({ html: '<p>1Z999AA10123456784</p> 9400111899223197428490 9612345678901234567890' });
  assert.deepEqual(r.map((x) => x.carrier).sort(), ['fedex', 'ups', 'usps']);
});

test('bare 12-digit numbers need "tracking" nearby and the word FedEx', () => {
  assert.equal(parseOrderEmail({ text: 'FedEx tracking number: 123456789012' }).length, 1);
  assert.equal(parseOrderEmail({ text: 'FedEx order total 123456789012' }).length, 0);
  assert.equal(parseOrderEmail({ text: 'Tracking 123456789012 via DHL' }).length, 0);
});

test('deduplicates and ignores unrelated numbers', () => {
  const r = parseOrderEmail({ subject: '1Z999AA10123456784', text: 'again 1Z999AA10123456784, phone 4045551234' });
  assert.equal(r.length, 1);
});
