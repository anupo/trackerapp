import { makeUser, addPackage, addEvent } from './helpers/env.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { db } from '../src/db.js';
import { checkStuck, sendDigests, localParts } from '../src/alerts.js';
import { setPushSender } from '../src/push.js';

const sent = [];
setPushSender(async (token, msg) => { sent.push({ token, ...msg }); });
const hoursAgo = (h) => new Date(Date.now() - h * 3600_000).toISOString();

test('stuck alert: fires once for an in-transit package with no scan for 48h+', async () => {
  sent.length = 0;
  const pkg = addPackage(db, makeUser(db), { label: 'Desk lamp' });
  addEvent(db, pkg, hoursAgo(72));
  await checkStuck();
  assert.equal(sent.length, 1);
  assert.match(sent[0].title, /Desk lamp hasn't moved/);
  assert.match(sent[0].body, /No new scan in 3 days/);
  await checkStuck();
  assert.equal(sent.length, 1, 'does not repeat');
});

test('stuck alert: ignores recent scans, delivered, archived, free users and opted-out users', async () => {
  sent.length = 0;
  const recent = addPackage(db, makeUser(db)); addEvent(db, recent, hoursAgo(10));
  const delivered = addPackage(db, makeUser(db), { status: 'delivered' }); addEvent(db, delivered, hoursAgo(100));
  const archived = addPackage(db, makeUser(db)); addEvent(db, archived, hoursAgo(100));
  db.prepare('UPDATE packages SET archived = 1 WHERE id = ?').run(archived.id);
  const free = addPackage(db, makeUser(db, { premium: false })); addEvent(db, free, hoursAgo(100));
  const optedOutUser = makeUser(db);
  db.prepare('UPDATE users SET stuck_enabled = 0 WHERE id = ?').run(optedOutUser.id);
  const optedOut = addPackage(db, optedOutUser); addEvent(db, optedOut, hoursAgo(100));
  await checkStuck();
  assert.equal(sent.length, 0);
});

test('stuck alert: expired premium gets nothing', async () => {
  sent.length = 0;
  const pkg = addPackage(db, makeUser(db, { expires: Date.now() - 1000 }));
  addEvent(db, pkg, hoursAgo(100));
  await checkStuck();
  assert.equal(sent.length, 0);
});

// Picks a timezone where it is currently 8am so the digest window is open.
const tzAt8 = Intl.supportedValuesOf('timeZone').find((tz) => localParts(tz).hour === 8);

test('morning digest: lists packages arriving today, once per day', { skip: !tzAt8 }, async () => {
  sent.length = 0;
  const user = makeUser(db, { tz: tzAt8 });
  addPackage(db, user, { label: 'Book', status: 'out_for_delivery' });
  addPackage(db, user, { label: 'Shoes', status: 'in_transit', eta: new Date().toISOString() });
  addPackage(db, user, { label: 'Far away', status: 'in_transit' });
  await sendDigests();
  const mine = sent.filter((m) => m.token === user.push_token && /arriving today/.test(m.title));
  assert.equal(mine.length, 1);
  assert.match(mine[0].title, /2 packages/);
  assert.match(mine[0].body, /Book/);
  assert.doesNotMatch(mine[0].body, /Far away/);
  const before = sent.length;
  await sendDigests();
  assert.equal(sent.length, before, 'second run the same day sends nothing');
});

test('morning digest: nothing arriving means no push', { skip: !tzAt8 }, async () => {
  sent.length = 0;
  const user = makeUser(db, { tz: tzAt8, push: 'ExpoPushToken[quiet]' });
  addPackage(db, user, { status: 'in_transit' });
  await sendDigests();
  assert.equal(sent.filter((m) => m.token === 'ExpoPushToken[quiet]').length, 0);
});

test('morning digest: respects the opt-out switch', { skip: !tzAt8 }, async () => {
  sent.length = 0;
  const user = makeUser(db, { tz: tzAt8, push: 'ExpoPushToken[optout]' });
  db.prepare('UPDATE users SET digest_enabled = 0 WHERE id = ?').run(user.id);
  addPackage(db, user, { status: 'out_for_delivery' });
  await sendDigests();
  assert.equal(sent.filter((m) => m.token === 'ExpoPushToken[optout]').length, 0);
});

test('localParts falls back to UTC for a bad timezone', () => {
  const p = localParts('Not/AZone');
  assert.match(p.day, /^\d{4}-\d{2}-\d{2}$/);
});
