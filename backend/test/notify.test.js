import { makeUser, addPackage } from './helpers/env.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { db } from '../src/db.js';
import { inQuietHours, packageAllows, notifyUser, flushPending } from '../src/notify.js';
import { setPushSender } from '../src/push.js';

const sent = [];
setPushSender(async (token, msg) => { sent.push({ token, ...msg }); });
const at = (h) => new Date(Date.UTC(2026, 10, 26, h, 0, 0)); // UTC clock, users below use tz UTC
const msg = (t = 'T') => ({ title: t, body: 'b', data: {} });

test('quiet hours wrap past midnight', () => {
  const u = { tz: 'UTC', quiet_start: 22, quiet_end: 7 };
  assert.equal(inQuietHours(u, at(23)), true);
  assert.equal(inQuietHours(u, at(3)), true);
  assert.equal(inQuietHours(u, at(7)), false);
  assert.equal(inQuietHours(u, at(12)), false);
});
test('quiet hours within one day, disabled, and zero-length', () => {
  assert.equal(inQuietHours({ tz: 'UTC', quiet_start: 13, quiet_end: 15 }, at(14)), true);
  assert.equal(inQuietHours({ tz: 'UTC', quiet_start: null, quiet_end: null }, at(3)), false);
  assert.equal(inQuietHours({ tz: 'UTC', quiet_start: 5, quiet_end: 5 }, at(5)), false);
});
test('quiet hours use the user timezone', () => {
  const u = { tz: 'America/New_York', quiet_start: 22, quiet_end: 7 };
  assert.equal(inQuietHours(u, at(3)), true); // 3 UTC = 10pm New York (EST)
  assert.equal(inQuietHours(u, at(17)), false); // noon New York
});
test('package rules: all, important, off', () => {
  assert.equal(packageAllows({ notify: 'all' }, 'normal'), true);
  assert.equal(packageAllows({ notify: 'important' }, 'normal'), false);
  assert.equal(packageAllows({ notify: 'important' }, 'important'), true);
  assert.equal(packageAllows({ notify: 'off' }, 'important'), false);
  assert.equal(packageAllows(null, 'normal'), true);
});
test('notifyUser sends, mutes and respects missing tokens', async () => {
  sent.length = 0;
  const u = makeUser(db);
  assert.equal(await notifyUser(u, msg()), 'sent');
  assert.equal(await notifyUser(u, msg(), { pkg: { notify: 'off' } }), 'muted');
  assert.equal(await notifyUser({ ...u, push_token: null }, msg()), 'no_token');
  assert.equal(sent.length, 1);
});
test('during quiet hours pushes are held, then flushed after quiet hours end', async () => {
  sent.length = 0;
  const u = makeUser(db, { push: 'ExpoPushToken[q1]' });
  db.prepare('UPDATE users SET quiet_start = 0, quiet_end = 23 WHERE id = ?').run(u.id);
  const quiet = db.prepare('SELECT * FROM users WHERE id = ?').get(u.id);
  assert.equal(await notifyUser(quiet, msg('one'), { now: at(5) }), 'queued');
  assert.equal(await notifyUser(quiet, msg('two'), { now: at(6) }), 'queued');
  assert.equal(sent.length, 0);
  await flushPending(at(5));
  assert.equal(sent.length, 0, 'still quiet');
  await flushPending(at(23)); // 23:00 is outside [0, 23)
  assert.deepEqual(sent.map((m) => m.title), ['one', 'two']);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM pending_pushes WHERE user_id = ?').get(u.id).n, 0);
});
test('many held pushes collapse into one summary', async () => {
  sent.length = 0;
  const u = makeUser(db, { push: 'ExpoPushToken[q2]' });
  db.prepare('UPDATE users SET quiet_start = 0, quiet_end = 23 WHERE id = ?').run(u.id);
  const quiet = db.prepare('SELECT * FROM users WHERE id = ?').get(u.id);
  for (let i = 0; i < 5; i++) await notifyUser(quiet, msg(`p${i}`), { now: at(2) });
  await flushPending(at(23));
  assert.equal(sent.length, 1);
  assert.match(sent[0].title, /5 package updates/);
});
test('a package rule also applies to held pushes (muted never queues)', async () => {
  const u = makeUser(db);
  db.prepare('UPDATE users SET quiet_start = 0, quiet_end = 23 WHERE id = ?').run(u.id);
  const quiet = db.prepare('SELECT * FROM users WHERE id = ?').get(u.id);
  const pkg = addPackage(db, u);
  db.prepare("UPDATE packages SET notify = 'off' WHERE id = ?").run(pkg.id);
  const r = await notifyUser(quiet, msg(), { pkg: { ...pkg, notify: 'off' }, now: at(2) });
  assert.equal(r, 'muted');
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM pending_pushes WHERE user_id = ?').get(u.id).n, 0);
});
