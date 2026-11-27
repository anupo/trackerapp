import { mockFetch, makeUser } from './helpers/env.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { db } from '../src/db.js';
import { handleInbound, inboxAddress, listMail, mailFilePath, deleteAllMail, purgeOldMail, inboundRoute } from '../src/inbound.js';
import { setPushSender } from '../src/push.js';

const sent = [];
setPushSender(async (token, msg) => { sent.push({ token, ...msg }); });

const NUMBER = '9400111899223197428490';
mockFetch([
  ['/oauth2/v3/token', { access_token: 'S', expires_in: 3600 }],
  ['/tracking/v3/tracking/', {
    statusCategory: 'In Transit', statusSummary: 'Arrived at facility',
    trackingEvents: [{ eventTimestamp: '2026-11-24T10:00:00Z', eventType: 'Arrived', eventCity: 'ATLANTA', eventState: 'GA' }]
  }]
]);

const att = (cid, fill, name = `${cid}.jpg`) => ({
  Name: name, ContentType: 'image/jpeg', ContentID: `<${cid}>`, Content: Buffer.alloc(6000, fill).toString('base64')
});
const digest = (user, extra = {}) => ({
  OriginalRecipient: inboxAddress(user),
  From: 'USPSInformedDelivery@email.informeddelivery.usps.com',
  FromFull: { Email: 'USPSInformedDelivery@email.informeddelivery.usps.com' },
  Subject: 'Your Daily Digest for Wed, 11/25',
  HtmlBody: `<img src="cid:logo" alt="USPS logo"><img src="cid:mp1" alt="Scanned mail"><img src="cid:mp2" alt="Scanned mail">
             <p>Arriving soon: ${NUMBER}</p>`,
  Attachments: [att('logo', 5, 'usps-logo.png'), att('mp1', 1), att('mp2', 2)],
  ...extra
});

test('inbox address is stable, per user and unique', () => {
  const a = makeUser(db); const b = makeUser(db);
  const addrA = inboxAddress(a);
  assert.match(addrA, /^[0-9a-f]{16}@inbound\.test$/);
  assert.equal(inboxAddress(db.prepare('SELECT * FROM users WHERE id = ?').get(a.id)), addrA);
  assert.notEqual(inboxAddress(b), addrA);
});

test('digest: stores mail images, adds the package, pushes a summary', async () => {
  sent.length = 0;
  const user = makeUser(db);
  const r = await handleInbound(digest(user));
  assert.deepEqual(r, { ok: true, kind: 'digest', pieces: 2, packages: 1 });

  const mail = listMail(user.id);
  assert.equal(mail.length, 2);
  assert.ok(existsSync(mailFilePath(user.id, mail[0].id)));

  const pkg = db.prepare('SELECT * FROM packages WHERE user_id = ?').get(user.id);
  assert.equal(pkg.tracking_number, NUMBER);
  assert.equal(pkg.carrier, 'usps');
  assert.equal(pkg.status, 'in_transit');

  assert.equal(sent.length, 1);
  assert.match(sent[0].body, /2 mail pieces and 1 new package/);
  assert.deepEqual(sent[0].data, { screen: 'mail' });
});

test('digest forwarded twice does not duplicate anything', async () => {
  const user = makeUser(db);
  await handleInbound(digest(user));
  sent.length = 0;
  const again = await handleInbound(digest(user));
  assert.equal(again.pieces, 0);
  assert.equal(again.packages, 0);
  assert.equal(listMail(user.id).length, 2);
  assert.equal(sent.length, 0);
});

test('free (non-premium) users are ignored', async () => {
  const user = makeUser(db, { premium: false });
  const r = await handleInbound(digest(user));
  assert.equal(r.kind, 'not_premium');
  assert.equal(listMail(user.id).length, 0);
});

test('unknown recipients and unrelated email are ignored', async () => {
  assert.equal((await handleInbound({ OriginalRecipient: 'nobody@inbound.test' })).ok, false);
  const user = makeUser(db);
  const r = await handleInbound(digest(user, { From: 'news@example.com', FromFull: { Email: 'news@example.com' }, Subject: 'Sale!', HtmlBody: '<p>Big sale this weekend</p>', Attachments: [] }));
  assert.equal(r.kind, 'ignored');
});

test("Gmail forwarding confirmation is surfaced so the user can finish setup", async () => {
  const user = makeUser(db);
  const r = await handleInbound({
    OriginalRecipient: inboxAddress(user),
    FromFull: { Email: 'forwarding-noreply@google.com' },
    Subject: 'Gmail Forwarding Confirmation',
    TextBody: 'Confirmation code: 123456789 Or click https://mail-settings.google.com/mail/vf-%5BANGjdJ%5D-abc to confirm'
  });
  assert.equal(r.kind, 'verification');
  const v = JSON.parse(db.prepare('SELECT fwd_verification FROM users WHERE id = ?').get(user.id).fwd_verification);
  assert.equal(v.code, '123456789');
  assert.match(v.link, /^https:\/\/mail-settings\.google\.com\/mail\/vf-/);
});

test('mail images are private to their owner', async () => {
  const owner = makeUser(db); const other = makeUser(db);
  await handleInbound(digest(owner));
  const id = listMail(owner.id)[0].id;
  assert.ok(mailFilePath(owner.id, id));
  assert.equal(mailFilePath(other.id, id), null);
});

test('deleteAllMail removes rows and files', async () => {
  const user = makeUser(db);
  await handleInbound(digest(user));
  const file = mailFilePath(user.id, listMail(user.id)[0].id);
  deleteAllMail(user.id);
  assert.equal(listMail(user.id).length, 0);
  assert.equal(existsSync(file), false);
});

test('purgeOldMail deletes images older than the retention period only', async () => {
  const user = makeUser(db);
  await handleInbound(digest(user));
  const [first, second] = listMail(user.id);
  const oldFile = mailFilePath(user.id, first.id);
  db.prepare('UPDATE mail_pieces SET created_at = ? WHERE id = ?').run(Date.now() - 40 * 86_400_000, first.id);
  assert.equal(purgeOldMail(), 1);
  assert.equal(existsSync(oldFile), false);
  assert.ok(mailFilePath(user.id, second.id));
});

test('webhook route requires the shared secret', async () => {
  const mk = () => { const r = { code: 200 }; r.status = (c) => { r.code = c; return r; }; r.json = (b) => { r.body = b; return r; }; return r; };
  const bad = mk();
  await inboundRoute({ query: { secret: 'wrong' }, body: {} }, bad);
  assert.equal(bad.code, 401);
  const good = mk();
  await inboundRoute({ query: { secret: 'test-secret' }, body: { OriginalRecipient: 'x@inbound.test' } }, good);
  assert.equal(good.code, 200);
});

test('order emails (Amazon, Walmart...) add every carrier tracking number found', async () => {
  sent.length = 0;
  mockFetch([
    ['/oauth', { access_token: 'T', expires_in: 3600 }],
    ['/details/', { trackResponse: { shipment: [{ package: [{ activity: [{ status: { type: 'I', description: 'Origin Scan' }, date: '20261125', time: '080000', location: { address: { city: 'X', stateProvince: 'GA' } } }] }] }] } }],
    ['/tracking/v3/', { statusCategory: 'In Transit', statusSummary: 'Accepted', trackingEvents: [] }]
  ]);
  const user = makeUser(db);
  const r = await handleInbound({
    OriginalRecipient: inboxAddress(user),
    FromFull: { Email: 'shipment-tracking@amazon.com' }, FromName: 'Amazon.com',
    Subject: 'Your Amazon order has shipped',
    HtmlBody: '<p>Carrier UPS, tracking 1Z999AA10123456784. Second box USPS 9400111899223197428490.</p><p>Order 112-3456789-0123456</p>'
  });
  assert.equal(r.kind, 'order');
  assert.equal(r.packages, 2);
  const rows = db.prepare('SELECT carrier, label FROM packages WHERE user_id = ? ORDER BY carrier').all(user.id);
  assert.deepEqual(rows.map((x) => x.carrier), ['ups', 'usps']);
  assert.equal(rows[0].label, 'Amazon.com');
  assert.match(sent.at(-1).body, /2 new packages from Amazon\.com/);
});

test('order emails: free users are ignored and plain order numbers are not mistaken for tracking', async () => {
  const free = makeUser(db, { premium: false });
  const body = { FromFull: { Email: 'orders@shop.com' }, Subject: 'Shipped', HtmlBody: 'Track: 1Z999AA10123456784' };
  assert.equal((await handleInbound({ ...body, OriginalRecipient: inboxAddress(free) })).kind, 'not_premium');
  const user = makeUser(db);
  const r = await handleInbound({ OriginalRecipient: inboxAddress(user), FromFull: { Email: 'orders@shop.com' }, Subject: 'Receipt', HtmlBody: 'Order 123456789012 total $20. Call 4045551234.' });
  assert.equal(r.kind, 'ignored');
});
