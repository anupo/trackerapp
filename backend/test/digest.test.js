import './helpers/env.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseDigest } from '../src/inbound.js';

const img = (cid, type = 'image/jpeg', size = 6000, name = `${cid}.jpg`, fill = 1) => ({
  Name: name, ContentType: type, ContentID: `<${cid}>`, Content: Buffer.alloc(size, fill).toString('base64')
});

test('extracts USPS tracking numbers and ignores other long numbers', () => {
  const html = `<p>Package 9400111899223197428490 arriving</p><p>Also EA123456789US</p><p>Order 123456789012 and phone 4045551234</p>`;
  const r = parseDigest({ html });
  assert.deepEqual(r.tracking.sort(), ['9400111899223197428490', 'EA123456789US']);
});

test('deduplicates repeated tracking numbers', () => {
  const r = parseDigest({ html: '<a>9400111899223197428490</a>', text: 'Tracking 9400111899223197428490' });
  assert.equal(r.tracking.length, 1);
});

test('keeps real mail images; drops logos, tiny pixels and non-cid images', () => {
  const html = `
    <img src="cid:logo" alt="USPS Informed Delivery logo">
    <img src="cid:mp1" alt="Scanned image of mail piece">
    <img src="cid:mp2" alt="Acme Bank">
    <img src="cid:pixel" alt="">
    <img src="https://tracker.example.com/p.gif" alt="">
    <img src="cid:doc" alt="x">`;
  const r = parseDigest({
    html,
    attachments: [
      img('logo', 'image/png', 9000, 'usps-logo.png'),
      img('mp1', 'image/jpeg', 6000, 'a.jpg', 1),
      img('mp2', 'image/jpeg', 7000, 'b.jpg', 2),
      img('pixel', 'image/gif', 40),
      img('doc', 'application/pdf', 9000)
    ]
  });
  assert.equal(r.pieces.length, 2);
  assert.equal(r.pieces[0].sender, null, 'generic alt text is not a sender');
  assert.equal(r.pieces[1].sender, 'Acme Bank');
  assert.equal(r.pieces[0].ext, 'jpg');
});

test('handles empty and malformed input', () => {
  assert.deepEqual(parseDigest({}), { tracking: [], pieces: [] });
  assert.equal(parseDigest({ html: '<img src="cid:x">', attachments: [] }).pieces.length, 0);
});
