import './helpers/env.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { db } from '../src/db.js';
import { handleWebhook } from '../src/billing.js';
import { makeUser } from './helpers/env.js';

const res = () => {
  const r = { code: 200, body: null };
  r.status = (c) => { r.code = c; return r; };
  r.json = (b) => { r.body = b; return r; };
  return r;
};
const req = (event, auth = 'rc-secret') => ({ get: () => auth, body: { event } });
const row = (id) => db.prepare('SELECT premium, premium_expires_at FROM users WHERE id = ?').get(id);

test('webhook rejects a wrong Authorization header', () => {
  const r = res();
  handleWebhook(req({ type: 'INITIAL_PURCHASE', app_user_id: 'x' }, 'wrong'), r);
  assert.equal(r.code, 401);
});

test('trial start / purchase grants premium until the expiry', () => {
  const u = makeUser(db, { premium: false });
  handleWebhook(req({ type: 'INITIAL_PURCHASE', period_type: 'TRIAL', app_user_id: u.id, expiration_at_ms: 4102444800000 }), res());
  assert.deepEqual({ ...row(u.id) }, { premium: 1, premium_expires_at: 4102444800000 });
});

test('renewal extends access', () => {
  const u = makeUser(db, { premium: false });
  handleWebhook(req({ type: 'RENEWAL', app_user_id: u.id, expiration_at_ms: 4200000000000 }), res());
  assert.equal(row(u.id).premium_expires_at, 4200000000000);
});

test('cancellation keeps access until it expires; expiration turns it off', () => {
  const u = makeUser(db, { premium: false });
  handleWebhook(req({ type: 'INITIAL_PURCHASE', app_user_id: u.id, expiration_at_ms: 4102444800000 }), res());
  handleWebhook(req({ type: 'CANCELLATION', app_user_id: u.id, expiration_at_ms: 4102444800000 }), res());
  assert.equal(row(u.id).premium, 1);
  handleWebhook(req({ type: 'EXPIRATION', app_user_id: u.id }), res());
  assert.equal(row(u.id).premium, 0);
});

test('events without a user id are acknowledged and ignored', () => {
  const r = res();
  handleWebhook(req({ type: 'TEST' }), r);
  assert.deepEqual(r.body, { ok: true });
});
