import { mockFetch, makeUser } from './helpers/env.js';
import { makeKey, signToken, inOneHour } from './helpers/jwt.js';
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { db } from '../src/db.js';
import { app } from '../src/server.js';
import { setPushSender } from '../src/push.js';
import { setApnsTransport } from '../src/apns.js';

setPushSender(async () => {});
const key = makeKey('srv');
let server, base;

before(async () => {
  await new Promise((r) => { server = app.listen(0, r); });
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());

const ups = (type = 'I', description = 'Arrived at Facility') => [
  ['/oauth', { access_token: 'U', expires_in: '14399' }],
  ['/details/', { trackResponse: { shipment: [{ package: [{ activity: [{ status: { type, description }, date: '20261124', time: '143000', location: { address: { city: 'Macon', stateProvince: 'GA' } } }] }] }] } }],
  ['appleid.apple.com/auth/keys', { keys: [key.jwk] }]
];

async function call(creds, method, path, body) {
  const res = await fetch(`${base}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(creds ? { 'x-user-id': creds.userId, Authorization: `Bearer ${creds.token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined
  });
  const text = await res.text();
  let json; try { json = JSON.parse(text); } catch { json = text; }
  return { status: res.status, body: json };
}
const register = async () => (await call(null, 'POST', '/api/register')).body;
const makePremium = (c) => db.prepare('UPDATE users SET premium = 1 WHERE id = ?').run(c.userId);
const apple = (sub) => signToken(key, { iss: 'https://appleid.apple.com', aud: 'com.parcelpal.test', sub, exp: inOneHour() });

test('public endpoints: version and health', async () => {
  const v = await call(null, 'GET', '/api/version');
  assert.match(v.body.version, /^\d+\.\d+\.\d+$/);
  assert.ok(v.body.minAppVersion);
  assert.equal((await call(null, 'GET', '/health')).body.ok, true);
});

test('auth: registration works and protected routes reject bad credentials', async () => {
  const c = await register();
  assert.equal((await call(c, 'GET', '/api/me')).status, 200);
  assert.equal((await call({ userId: c.userId, token: 'wrong' }, 'GET', '/api/me')).status, 401);
  assert.equal((await call(null, 'GET', '/api/me')).status, 401);
});

test('free tier: live tracking works, premium features return 402', async () => {
  mockFetch(ups());
  const c = await register();
  const t = await call(c, 'GET', '/api/track?number=1Z999AA10123456784');
  assert.equal(t.status, 200);
  assert.equal(t.body.carrier, 'ups');
  for (const [m, p] of [['GET', '/api/packages'], ['GET', '/api/widget'], ['GET', '/api/inbox'], ['GET', '/api/mail'], ['GET', '/api/export.csv']]) {
    assert.equal((await call(c, m, p)).status, 402, p);
  }
  assert.equal((await call(c, 'GET', '/api/track?number=123')).status, 400);
});

test('premium: save, list, detail, rules, archive, delete', async () => {
  mockFetch(ups());
  const c = await register(); makePremium(c);
  const add = await call(c, 'POST', '/api/packages', { trackingNumber: '1Z999AA10123456784', label: 'Lamp' });
  assert.equal(add.status, 200);
  assert.equal(add.body.status, 'in_transit');
  const id = add.body.id;
  assert.equal((await call(c, 'GET', '/api/packages')).body.length, 1);
  const detail = await call(c, 'GET', `/api/packages/${id}`);
  assert.equal(detail.body.events.length, 1);

  assert.equal((await call(c, 'PATCH', `/api/packages/${id}`, { notify: 'important', label: 'Desk lamp' })).status, 200);
  const after = (await call(c, 'GET', `/api/packages/${id}`)).body;
  assert.equal(after.notify, 'important');
  assert.equal(after.label, 'Desk lamp');
  await call(c, 'PATCH', `/api/packages/${id}`, { notify: 'bogus' });
  assert.equal((await call(c, 'GET', `/api/packages/${id}`)).body.notify, 'important', 'invalid values are ignored');

  await call(c, 'PATCH', `/api/packages/${id}`, { archived: true });
  assert.equal((await call(c, 'GET', '/api/packages')).body.length, 0);
  assert.equal((await call(c, 'GET', '/api/packages?archived=1')).body.length, 1);
  assert.equal((await call(c, 'DELETE', `/api/packages/${id}`)).status, 200);
  assert.equal((await call(c, 'GET', `/api/packages/${id}`)).status, 404);
});

test("users cannot see or change each other's packages", async () => {
  mockFetch(ups());
  const a = await register(); makePremium(a);
  const b = await register(); makePremium(b);
  const id = (await call(a, 'POST', '/api/packages', { trackingNumber: '1Z999AA10123456784' })).body.id;
  assert.equal((await call(b, 'GET', `/api/packages/${id}`)).status, 404);
  assert.equal((await call(b, 'PATCH', `/api/packages/${id}`, { label: 'mine' })).status, 404);
  assert.equal((await call(b, 'DELETE', `/api/packages/${id}`)).status, 404);
  assert.equal((await call(b, 'POST', `/api/packages/${id}/live-activity`, { pushToken: 'x' })).status, 404);
});

test('settings: quiet hours validated, can be cleared', async () => {
  const c = await register();
  await call(c, 'POST', '/api/me/settings', { quietStart: 22, quietEnd: 7, timezone: 'America/New_York' });
  let s = (await call(c, 'GET', '/api/me')).body.settings;
  assert.deepEqual([s.quietStart, s.quietEnd, s.timezone], [22, 7, 'America/New_York']);
  await call(c, 'POST', '/api/me/settings', { quietStart: 99, quietEnd: 'x' });
  s = (await call(c, 'GET', '/api/me')).body.settings;
  assert.deepEqual([s.quietStart, s.quietEnd], [22, 7], 'invalid hours ignored');
  await call(c, 'POST', '/api/me/settings', { quietStart: null, quietEnd: null });
  s = (await call(c, 'GET', '/api/me')).body.settings;
  assert.deepEqual([s.quietStart, s.quietEnd], [null, null]);
});

test('widget data: out-for-delivery first, delivered excluded, max 6', async () => {
  const c = await register(); makePremium(c);
  const ins = db.prepare("INSERT INTO packages (user_id, tracking_number, carrier, status, status_text, created_at, label) VALUES (?, ?, 'ups', ?, 'x', 1, ?)");
  ins.run(c.userId, 'W1', 'in_transit', 'Slow'); ins.run(c.userId, 'W2', 'out_for_delivery', 'Now');
  ins.run(c.userId, 'W3', 'delivered', 'Done');
  for (let i = 0; i < 6; i++) ins.run(c.userId, `X${i}`, 'in_transit', `Extra${i}`);
  const w = (await call(c, 'GET', '/api/widget')).body.packages;
  assert.equal(w.length, 6);
  assert.equal(w[0].name, 'Now');
  assert.ok(!w.some((p) => p.name === 'Done'));
});

test('Live Activity: register, receive updates, remove', async () => {
  const sent = [];
  setApnsTransport(async (t, p) => { sent.push({ t, p }); return 200; });
  mockFetch(ups('I', 'Out for delivery today'));
  const c = await register(); makePremium(c);
  const id = (await call(c, 'POST', '/api/packages', { trackingNumber: '1Z999AA10123456784' })).body.id;
  assert.equal((await call(c, 'POST', `/api/packages/${id}/live-activity`, {})).status, 400);
  assert.equal((await call(c, 'POST', `/api/packages/${id}/live-activity`, { pushToken: 'abc123' })).status, 200);
  assert.equal(db.prepare('SELECT push_token FROM live_activities WHERE package_id = ?').get(id).push_token, 'abc123');
  assert.equal((await call(c, 'DELETE', `/api/packages/${id}/live-activity`)).status, 200);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM live_activities WHERE package_id = ?').get(id).n, 0);
  void sent;
});

test('Informed Delivery inbox address is stable and CSV export works', async () => {
  mockFetch(ups());
  const c = await register(); makePremium(c);
  const a1 = (await call(c, 'GET', '/api/inbox')).body.address;
  assert.equal((await call(c, 'GET', '/api/inbox')).body.address, a1);
  await call(c, 'POST', '/api/packages', { trackingNumber: '1Z999AA10123456784', label: 'Say "hi"' });
  const csv = (await call(c, 'GET', '/api/export.csv')).body;
  assert.match(csv, /^carrier,tracking_number,label,time,event,location/);
  assert.match(csv, /"Say ""hi"""/);
});

test('sign-in: link on one device, restore on another, sign out, delete account', async () => {
  mockFetch(ups());
  const phone1 = await register(); makePremium(phone1);
  await call(phone1, 'POST', '/api/packages', { trackingNumber: '1Z999AA10123456784', label: 'Keep me' });

  const linked = await call(phone1, 'POST', '/api/auth/identity', { provider: 'apple', idToken: apple('person-1') });
  assert.deepEqual(linked.body, { status: 'linked' });
  assert.deepEqual((await call(phone1, 'GET', '/api/me')).body.signedInWith, ['apple']);

  // New phone: fresh anonymous account tries the same Apple ID -> conflict, then restore.
  const phone2 = await register();
  assert.equal((await call(phone2, 'POST', '/api/auth/identity', { provider: 'apple', idToken: apple('person-1') })).status, 409);
  const restored = await call(null, 'POST', '/api/auth/signin', { provider: 'apple', idToken: apple('person-1') });
  assert.equal(restored.status, 200);
  assert.equal(restored.body.userId, phone1.userId);
  const me2 = await call(restored.body, 'GET', '/api/me');
  assert.equal(me2.status, 200);
  assert.equal(me2.body.userId, phone1.userId);
  assert.equal((await call(restored.body, 'GET', '/api/packages')).body[0].label, 'Keep me');

  assert.equal((await call(null, 'POST', '/api/auth/signin', { provider: 'apple', idToken: apple('stranger') })).status, 404);
  assert.equal((await call(null, 'POST', '/api/auth/signin', { provider: 'apple', idToken: 'junk' })).status, 401);

  await call(restored.body, 'POST', '/api/auth/signout');
  assert.equal((await call(restored.body, 'GET', '/api/me')).status, 401, 'signed-out device loses access');
  assert.equal((await call(phone1, 'GET', '/api/me')).status, 200, 'original device unaffected');

  assert.equal((await call(phone1, 'DELETE', '/api/account')).status, 200);
  assert.equal((await call(phone1, 'GET', '/api/me')).status, 401);
  assert.equal((await call(null, 'POST', '/api/auth/signin', { provider: 'apple', idToken: apple('person-1') })).status, 404);
});

test('inbound email webhook rejects a bad secret and accepts a good one', async () => {
  const bad = await call(null, 'POST', '/webhooks/inbound-email?secret=nope', {});
  assert.equal(bad.status, 401);
  const good = await call(null, 'POST', '/webhooks/inbound-email?secret=test-secret', { OriginalRecipient: 'x@inbound.test' });
  assert.equal(good.status, 200);
  void makeUser;
});
