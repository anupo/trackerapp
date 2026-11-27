import { mockFetch, makeUser, addPackage } from './helpers/env.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { db } from '../src/db.js';
import { pollOnce } from '../src/poller.js';
import { setPushSender } from '../src/push.js';
import { dayKey, canSpend, recordCall, callsToday } from '../src/usage.js';

setPushSender(async () => {});
const ups = [
  ['/oauth', { access_token: 'U', expires_in: '14399' }],
  ['/details/', { trackResponse: { shipment: [{ package: [{ activity: [
    { status: { type: 'I', description: 'Arrived at Facility' }, date: '20261124', time: '143000', location: { address: { city: 'Macon', stateProvince: 'GA' } } }
  ] }] }] } }]
];
const trackCalls = (calls) => calls.filter((c) => c.url.includes('/details/')).length;
const reset = () => { db.exec('DELETE FROM packages; DELETE FROM api_usage;'); };

test('only due, active packages of premium users are checked, then rescheduled', async () => {
  reset();
  const calls = mockFetch(ups);
  const user = makeUser(db);
  const due = addPackage(db, user, { number: '1Z999AA10000000001' });
  const later = addPackage(db, user, { number: '1Z999AA10000000002' });
  const delivered = addPackage(db, user, { number: '1Z999AA10000000003', status: 'delivered' });
  const archived = addPackage(db, user, { number: '1Z999AA10000000004' });
  const free = addPackage(db, makeUser(db, { premium: false }), { number: '1Z999AA10000000005' });
  db.prepare('UPDATE packages SET next_check_at = ? WHERE id = ?').run(Date.now() + 3600_000, later.id);
  db.prepare('UPDATE packages SET archived = 1 WHERE id = ?').run(archived.id);

  const stats = await pollOnce();
  assert.equal(stats.due, 1);
  assert.equal(trackCalls(calls), 1);
  const row = db.prepare('SELECT next_check_at, last_checked FROM packages WHERE id = ?').get(due.id);
  assert.ok(row.last_checked > 0);
  assert.ok(row.next_check_at > Date.now(), 'rescheduled into the future');
  assert.equal(await (async () => (await pollOnce()).due)(), 0, 'not due again immediately');
  void delivered; void free;
});

test('the same tracking number saved by several users is fetched once', async () => {
  reset();
  const calls = mockFetch(ups);
  const number = '1Z999AA10000000010';
  const a = addPackage(db, makeUser(db), { number });
  const b = addPackage(db, makeUser(db), { number });
  const stats = await pollOnce();
  assert.equal(stats.due, 2);
  assert.equal(trackCalls(calls), 1);
  for (const p of [a, b]) assert.ok(db.prepare('SELECT last_checked FROM packages WHERE id = ?').get(p.id).last_checked > 0);
});

test('daily budget: normal checks stop at 90%, out-for-delivery gets the reserve, nothing after 100%', async () => {
  reset();
  process.env.UPS_DAILY_BUDGET = '10';
  db.prepare('INSERT INTO api_usage (day, carrier, calls) VALUES (?, ?, ?)').run(dayKey(), 'ups', 9);
  assert.equal(canSpend('ups', 'normal'), false);
  assert.equal(canSpend('ups', 'high'), true);

  const calls = mockFetch(ups);
  const user = makeUser(db);
  addPackage(db, user, { number: '1Z999AA10000000020', status: 'in_transit' });
  const urgent = addPackage(db, user, { number: '1Z999AA10000000021', status: 'out_for_delivery' });
  const stats = await pollOnce();
  assert.equal(trackCalls(calls), 1, 'only the urgent package used the reserve');
  assert.equal(stats.skippedForBudget, 1);
  assert.ok(db.prepare('SELECT last_checked FROM packages WHERE id = ?').get(urgent.id).last_checked > 0);
  assert.equal(canSpend('ups', 'high'), false, 'budget exhausted');
  delete process.env.UPS_DAILY_BUDGET;
});

test('carrier errors back off 30 minutes; long-unknown packages are archived', async () => {
  reset();
  mockFetch([['/oauth', { access_token: 'U', expires_in: '14399' }], ['/details/', { error: 'boom' }, 500]]);
  const user = makeUser(db);
  const flaky = addPackage(db, user, { number: '1Z999AA10000000030' });
  const ancient = addPackage(db, user, { number: '1Z999AA10000000031', status: 'unknown' });
  db.prepare('UPDATE packages SET created_at = ? WHERE id = ?').run(Date.now() - 30 * 86_400_000, ancient.id);
  const before = Date.now();
  await pollOnce();
  const f = db.prepare('SELECT next_check_at, archived FROM packages WHERE id = ?').get(flaky.id);
  assert.ok(f.next_check_at >= before + 29 * 60_000);
  assert.equal(f.archived, 0);
  assert.equal(db.prepare('SELECT archived FROM packages WHERE id = ?').get(ancient.id).archived, 1);
});

test('every carrier call is counted', async () => {
  reset();
  mockFetch(ups);
  addPackage(db, makeUser(db), { number: '1Z999AA10000000040' });
  await pollOnce();
  assert.equal(callsToday('ups'), 1);
  recordCall('ups');
  assert.equal(callsToday('ups'), 2);
});
