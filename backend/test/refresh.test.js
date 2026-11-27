import { mockFetch, makeUser, addPackage } from './helpers/env.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { db } from '../src/db.js';
import { refreshPackage } from '../src/refresh.js';
import { setPushSender } from '../src/push.js';

const sent = [];
setPushSender(async (token, msg) => { sent.push({ token, ...msg }); });

const ups = (type, description) => [
  ['/oauth', { access_token: 'U', expires_in: '14399' }],
  ['/details/', { trackResponse: { shipment: [{ package: [{ activity: [
    { status: { type, description }, date: '20261124', time: '143000', location: { address: { city: 'Macon', stateProvince: 'GA' } } },
    { status: { type: 'I', description: 'Departed Facility' }, date: '20261123', time: '220000', location: { address: { city: 'Atlanta', stateProvince: 'GA' } } }
  ] }] }] } }]
];

test('refresh stores history and pushes once when status changes', async () => {
  sent.length = 0;
  mockFetch(ups('D', 'Delivered'));
  const user = makeUser(db);
  const pkg = addPackage(db, user, { label: 'Headphones', status: 'in_transit', statusText: 'In Transit' });

  await refreshPackage(pkg);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM events WHERE package_id = ?').get(pkg.id).n, 2);
  const row = db.prepare('SELECT * FROM packages WHERE id = ?').get(pkg.id);
  assert.equal(row.status, 'delivered');
  assert.equal(sent.length, 1);
  assert.equal(sent[0].title, 'Headphones');
  assert.equal(sent[0].body, 'Delivered');
  assert.deepEqual(sent[0].data, { packageId: pkg.id });

  // Nothing changed -> no second push and no duplicate events.
  await refreshPackage(row);
  assert.equal(sent.length, 1);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM events WHERE package_id = ?').get(pkg.id).n, 2);
});

test('notify:false saves data without pushing (used right after adding a package)', async () => {
  sent.length = 0;
  mockFetch(ups('I', 'Arrived at Facility'));
  const pkg = addPackage(db, makeUser(db), { status: 'unknown', statusText: null });
  await refreshPackage(pkg, { notify: false });
  assert.equal(sent.length, 0);
  assert.equal(db.prepare('SELECT status FROM packages WHERE id = ?').get(pkg.id).status, 'in_transit');
});

test('new scan events clear the stuck-alert flag', async () => {
  mockFetch(ups('I', 'Arrived at Facility'));
  const pkg = addPackage(db, makeUser(db));
  db.prepare('UPDATE packages SET stuck_alerted = 1 WHERE id = ?').run(pkg.id);
  await refreshPackage(pkg, { notify: false });
  assert.equal(db.prepare('SELECT stuck_alerted FROM packages WHERE id = ?').get(pkg.id).stuck_alerted, 0);
});

test('user without a push token does not crash the refresh', async () => {
  mockFetch(ups('D', 'Delivered'));
  const pkg = addPackage(db, makeUser(db, { push: null }));
  await assert.doesNotReject(() => refreshPackage(pkg));
});

const upsWithEta = (type, description, etaDate) => [
  ['/oauth', { access_token: 'U', expires_in: '14399' }],
  ['/details/', { trackResponse: { shipment: [{ package: [{
    deliveryDate: [{ date: etaDate }],
    activity: [{ status: { type, description }, date: '20261124', time: '143000', location: { address: { city: 'Macon', stateProvince: 'GA' } } }]
  }] }] } }]
];

test('delivery date change sends its own push, even if the status text is the same', async () => {
  sent.length = 0;
  mockFetch(upsWithEta('I', 'Arrived at Facility', '20261129'));
  const pkg = addPackage(db, makeUser(db), { label: 'Chair', status: 'in_transit', statusText: 'Arrived at Facility', eta: '2026-11-27T00:00:00' });
  db.prepare('INSERT INTO events (package_id, ts, description, location) VALUES (?, ?, ?, ?)').run(pkg.id, '2026-11-24T14:30:00', 'Arrived at Facility', 'Macon, GA');
  await refreshPackage(pkg);
  assert.equal(sent.length, 1);
  assert.match(sent[0].body, /Delivery moved later: Sun, Nov 29 \(was Fri, Nov 27\)/);
});

test('status change plus date change is ONE push with the new date appended', async () => {
  sent.length = 0;
  mockFetch(upsWithEta('I', 'Delayed: weather', '20261201'));
  const pkg = addPackage(db, makeUser(db), { status: 'in_transit', statusText: 'On the way', eta: '2026-11-27T00:00:00' });
  await refreshPackage(pkg);
  assert.equal(sent.length, 1);
  assert.match(sent[0].body, /Delayed: weather · now Tue, Dec 1/);
});

test('"important only" packages skip routine scans but still get delivered and date-change pushes', async () => {
  sent.length = 0;
  const user = makeUser(db);
  mockFetch(upsWithEta('I', 'Arrived at Facility', '20261127'));
  const routine = addPackage(db, user, { status: 'in_transit', statusText: 'Departed' });
  db.prepare("UPDATE packages SET notify = 'important' WHERE id = ?").run(routine.id);
  await refreshPackage(db.prepare('SELECT * FROM packages WHERE id = ?').get(routine.id));
  assert.equal(sent.length, 0, 'routine scan is muted');

  mockFetch(upsWithEta('D', 'Delivered', '20261127'));
  const second = addPackage(db, user, { status: 'in_transit', statusText: 'Departed' });
  db.prepare("UPDATE packages SET notify = 'important' WHERE id = ?").run(second.id);
  await refreshPackage(db.prepare('SELECT * FROM packages WHERE id = ?').get(second.id));
  assert.equal(sent.length, 1);
  assert.equal(sent[0].body, 'Delivered');
});

test('"off" packages never push but history is still saved', async () => {
  sent.length = 0;
  mockFetch(upsWithEta('D', 'Delivered', '20261127'));
  const pkg = addPackage(db, makeUser(db));
  db.prepare("UPDATE packages SET notify = 'off' WHERE id = ?").run(pkg.id);
  await refreshPackage(db.prepare('SELECT * FROM packages WHERE id = ?').get(pkg.id));
  assert.equal(sent.length, 0);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM events WHERE package_id = ?').get(pkg.id).n, 1);
});

test('refresh schedules the next check; delivered stops the schedule', async () => {
  mockFetch(upsWithEta('I', 'Arrived at Facility', '20261201'));
  const a = addPackage(db, makeUser(db));
  await refreshPackage(a, { notify: false });
  assert.ok(db.prepare('SELECT next_check_at FROM packages WHERE id = ?').get(a.id).next_check_at > Date.now());
  mockFetch(upsWithEta('D', 'Delivered', '20261201'));
  const b = addPackage(db, makeUser(db));
  await refreshPackage(b, { notify: false });
  assert.equal(db.prepare('SELECT next_check_at FROM packages WHERE id = ?').get(b.id).next_check_at, 0);
});

test('Live Activity is updated when status changes, and ended on delivery', async () => {
  const { setApnsTransport } = await import('../src/apns.js');
  const { registerLiveActivity } = await import('../src/live.js');
  const calls = [];
  setApnsTransport(async (token, payload) => { calls.push({ token, payload }); return 200; });
  mockFetch(upsWithEta('D', 'Delivered', '20261201'));
  const pkg = addPackage(db, makeUser(db), { status: 'out_for_delivery', statusText: 'Out' });
  registerLiveActivity(pkg.id, 'activity-token-1');
  await refreshPackage(pkg);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].token, 'activity-token-1');
  assert.equal(calls[0].payload.aps.event, 'end');
  assert.equal(calls[0].payload.aps['content-state'].status, 'delivered');
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM live_activities WHERE package_id = ?').get(pkg.id).n, 0);
});
