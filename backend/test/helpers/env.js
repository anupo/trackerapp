// Import this FIRST in every test file: it points the app at an in-memory DB and a temp data dir.
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

process.env.NODE_ENV = 'test';
process.env.DB_PATH = ':memory:';
process.env.APPLE_AUDIENCES = 'com.parcelpal.test';
process.env.GOOGLE_CLIENT_IDS = 'google-client-1';
process.env.DATA_DIR = mkdtempSync(path.join(tmpdir(), 'parcelpal-test-'));
process.env.INBOUND_DOMAIN = 'inbound.test';
process.env.INBOUND_SECRET = 'test-secret';
process.env.REVENUECAT_WEBHOOK_AUTH = 'rc-secret';
for (const c of ['FEDEX', 'UPS', 'USPS']) {
  process.env[`${c}_CLIENT_ID`] = 'id';
  process.env[`${c}_CLIENT_SECRET`] = 'secret';
}

/** Replaces global fetch. routes: [matcher (substring or fn), body (or fn), status?] */
const realFetch = globalThis.fetch;
export function mockFetch(routes) {
  const calls = [];
  globalThis.fetch = async (url, opts = {}) => {
    const u = String(url);
    if (u.startsWith('http://127.0.0.1')) return realFetch(url, opts); // tests talking to their own server
    calls.push({ url: u, opts });
    const hit = routes.find(([m]) => (typeof m === 'string' ? u.includes(m) : m(u, opts)));
    if (!hit) throw new Error(`unmocked fetch: ${u}`);
    const [, body, status = 200] = hit;
    const payload = typeof body === 'function' ? body(u, opts) : body;
    return new Response(JSON.stringify(payload), { status });
  };
  return calls;
}

let counter = 0;
export function makeUser(db, o = {}) {
  const id = `user${++counter}`;
  db.prepare(
    'INSERT INTO users (id, token, premium, premium_expires_at, push_token, tz, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
  ).run(id, 'tok', o.premium === false ? 0 : 1, o.expires ?? null, o.push ?? 'ExpoPushToken[test]', o.tz ?? 'UTC', Date.now());
  return db.prepare('SELECT * FROM users WHERE id = ?').get(id);
}

export function addPackage(db, user, o = {}) {
  const number = o.number ?? `1Z999AA1${String(++counter).padStart(8, '0')}`;
  db.prepare(
    'INSERT INTO packages (user_id, tracking_number, carrier, label, status, status_text, eta, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
  ).run(user.id, number, o.carrier ?? 'ups', o.label ?? null, o.status ?? 'in_transit', o.statusText ?? 'In Transit', o.eta ?? null, Date.now());
  return db.prepare('SELECT * FROM packages WHERE user_id = ? AND tracking_number = ?').get(user.id, number);
}

export function addEvent(db, pkg, ts, description = 'Scan') {
  db.prepare('INSERT INTO events (package_id, ts, description, location) VALUES (?, ?, ?, ?)').run(pkg.id, ts, description, '');
}
