import 'dotenv/config';
import express from 'express';
import rateLimit from 'express-rate-limit';
import { randomUUID, randomBytes } from 'node:crypto';
import { db } from './db.js';
import { trackPackageCached, detectCarrier, normalizeNumber } from './carriers/index.js';
import { refreshPackage } from './refresh.js';
import { startPoller } from './poller.js';
import { isPremium, syncFromRevenueCat, handleWebhook } from './billing.js';
import { inboundRoute, inboxAddress, listMail, mailFilePath, deleteAllMail } from './inbound.js';
import { VERSION, minAppVersion } from './version.js';
import { verifyIdentity, linkIdentity, signInWithIdentity, linkedProviders, tokenOk, endSession, deleteAccount } from './auth/identity.js';
import { registerLiveActivity, removeLiveActivity } from './live.js';
import path from 'node:path';
const app = express();
app.set('trust proxy', 1);

// Inbound email webhook needs a larger body limit (mail images), so it goes before the global parser.
app.post('/webhooks/inbound-email', express.json({ limit: '30mb' }), inboundRoute);

app.use(express.json());

// Public: lets the app check whether it is too old to talk to this server.
app.get('/api/version', (_req, res) => res.json({ version: VERSION, minAppVersion: minAppVersion() }));

// --- RevenueCat webhook (own auth header, no user auth) ---
app.post('/webhooks/revenuecat', handleWebhook);

// --- Registration: anonymous account per install ---
app.post('/api/register', rateLimit({ windowMs: 3600_000, limit: 20 }), (_req, res) => {
  const id = randomUUID();
  const token = randomBytes(24).toString('hex');
  db.prepare('INSERT INTO users (id, token, created_at) VALUES (?, ?, ?)').run(id, token, Date.now());
  res.json({ userId: id, token });
});

// --- Restore an account on a new device with Apple/Google sign-in ---
app.post('/api/auth/signin', rateLimit({ windowMs: 3600_000, limit: 30 }), async (req, res) => {
  try {
    const id = await verifyIdentity(req.body?.provider, req.body?.idToken);
    const session = signInWithIdentity(id.provider, id.sub);
    if (!session) return res.status(404).json({ error: 'no_account' });
    res.json(session);
  } catch (err) {
    res.status(err.status || 401).json({ error: err.message });
  }
});

// --- Auth middleware ---
function auth(req, res, next) {
  const id = req.get('x-user-id');
  const token = (req.get('authorization') || '').replace(/^Bearer /, '');
  const user = id && db.prepare('SELECT * FROM users WHERE id = ?').get(id);
  if (!tokenOk(user, token)) return res.status(401).json({ error: 'unauthorized' });
  req.user = user;
  req.token = token;
  next();
}

function premiumOnly(req, res, next) {
  if (!isPremium(req.user)) return res.status(402).json({ error: 'premium_required' });
  next();
}

const wrap = (fn) => (req, res) =>
  Promise.resolve(fn(req, res)).catch((err) => {
    console.error(err.message, err.body ? JSON.stringify(err.body).slice(0, 300) : '');
    res.status(err.status && err.status < 500 ? err.status : 502).json({ error: err.message });
  });

const api = express.Router();
api.use(auth);

const settingsOf = (u) => ({
  timezone: u.tz, digestEnabled: !!u.digest_enabled, stuckEnabled: !!u.stuck_enabled,
  quietStart: u.quiet_start, quietEnd: u.quiet_end
});

api.get('/me', (req, res) =>
  res.json({
    userId: req.user.id, premium: isPremium(req.user), settings: settingsOf(req.user),
    signedInWith: linkedProviders(req.user.id)
  }));

// --- Account: link Apple/Google sign-in, sign out, delete ---
api.post('/auth/identity', rateLimit({ windowMs: 3600_000, limit: 30, keyGenerator: (r) => r.get('x-user-id') }),
  wrap(async (req, res) => {
    const id = await verifyIdentity(req.body?.provider, req.body?.idToken);
    const r = linkIdentity(req.user.id, id.provider, id.sub);
    res.status(r.status === 'exists' ? 409 : 200).json(r.status === 'exists' ? { error: 'exists' } : r);
  }));

api.post('/auth/signout', (req, res) => { endSession(req.token); res.json({ ok: true }); });

api.delete('/account', (req, res) => { deleteAccount(req.user.id); res.json({ ok: true }); });

api.post('/me/settings', (req, res) => {
  const { timezone, digestEnabled, stuckEnabled, quietStart, quietEnd } = req.body || {};
  const u = req.user;
  let tz = u.tz;
  if (typeof timezone === 'string') {
    try { new Intl.DateTimeFormat('en', { timeZone: timezone }); tz = timezone; } catch { /* keep old */ }
  }
  // quietStart/quietEnd: local hours 0-23, or null to turn quiet hours off
  const hour = (v, old) => (v === undefined ? old : v === null ? null : Number.isInteger(v) && v >= 0 && v <= 23 ? v : old);
  db.prepare('UPDATE users SET tz = ?, digest_enabled = ?, stuck_enabled = ?, quiet_start = ?, quiet_end = ? WHERE id = ?').run(
    tz,
    digestEnabled === undefined ? u.digest_enabled : digestEnabled ? 1 : 0,
    stuckEnabled === undefined ? u.stuck_enabled : stuckEnabled ? 1 : 0,
    hour(quietStart, u.quiet_start),
    hour(quietEnd, u.quiet_end),
    u.id
  );
  res.json({ ok: true });
});


api.post('/me/push-token', (req, res) => {
  db.prepare('UPDATE users SET push_token = ? WHERE id = ?').run(req.body?.pushToken || null, req.user.id);
  res.json({ ok: true });
});

api.post('/me/sync-premium', wrap(async (req, res) => {
  res.json({ premium: await syncFromRevenueCat(req.user.id) });
}));

// --- FREE: live tracking lookup (nothing is stored) ---
api.get('/track', rateLimit({ windowMs: 60_000, limit: 20, keyGenerator: (r) => r.get('x-user-id') }),
  wrap(async (req, res) => {
    const number = normalizeNumber(req.query.number);
    if (number.length < 8) return res.status(400).json({ error: 'Enter a valid tracking number' });
    res.json(await trackPackageCached(number, req.query.carrier));
  }));

// --- PREMIUM: saved packages, history, notifications ---
api.get('/packages', premiumOnly, (req, res) => {
  const archived = req.query.archived === '1' ? 1 : 0;
  res.json(db.prepare(
    'SELECT * FROM packages WHERE user_id = ? AND archived = ? ORDER BY created_at DESC'
  ).all(req.user.id, archived));
});

api.post('/packages', premiumOnly, wrap(async (req, res) => {
  const number = normalizeNumber(req.body?.trackingNumber);
  const carrier = req.body?.carrier || detectCarrier(number);
  if (!carrier) return res.status(400).json({ error: 'Pick a carrier' });
  const info = db.prepare(
    'INSERT OR IGNORE INTO packages (user_id, tracking_number, carrier, label, created_at) VALUES (?, ?, ?, ?, ?)'
  ).run(req.user.id, number, carrier, req.body?.label || null, Date.now());
  const pkg = db.prepare('SELECT * FROM packages WHERE user_id = ? AND tracking_number = ?')
    .get(req.user.id, number);
  if (info.changes) await refreshPackage(pkg, { notify: false });
  res.json(db.prepare('SELECT * FROM packages WHERE id = ?').get(pkg.id));
}));

function ownPackage(req, res) {
  const p = db.prepare('SELECT * FROM packages WHERE id = ? AND user_id = ?').get(req.params.id, req.user.id);
  if (!p) res.status(404).json({ error: 'not_found' });
  return p;
}

api.get('/packages/:id', premiumOnly, (req, res) => {
  const p = ownPackage(req, res);
  if (!p) return;
  const events = db.prepare('SELECT ts, description, location FROM events WHERE package_id = ? ORDER BY ts DESC').all(p.id);
  res.json({ ...p, events });
});

api.post('/packages/:id/refresh', premiumOnly, wrap(async (req, res) => {
  const p = ownPackage(req, res);
  if (!p) return;
  await refreshPackage(p, { notify: false });
  res.json(db.prepare('SELECT * FROM packages WHERE id = ?').get(p.id));
}));

api.patch('/packages/:id', premiumOnly, (req, res) => {
  const p = ownPackage(req, res);
  if (!p) return;
  const label = 'label' in req.body ? req.body.label : p.label;
  const archived = 'archived' in req.body ? (req.body.archived ? 1 : 0) : p.archived;
  const notify = ['all', 'important', 'off'].includes(req.body.notify) ? req.body.notify : p.notify;
  db.prepare('UPDATE packages SET label = ?, archived = ?, notify = ? WHERE id = ?').run(label, archived, notify, p.id);
  res.json({ ok: true });
});

api.delete('/packages/:id', premiumOnly, (req, res) => {
  const p = ownPackage(req, res);
  if (!p) return;
  db.prepare('DELETE FROM packages WHERE id = ?').run(p.id);
  res.json({ ok: true });
});

// --- PREMIUM: iOS widget data and Live Activity registration ---
api.get('/widget', premiumOnly, (req, res) => {
  const rows = db.prepare(`
    SELECT id, label, carrier, tracking_number, status, status_text, eta FROM packages
    WHERE user_id = ? AND archived = 0 AND status != 'delivered'
    ORDER BY CASE status WHEN 'out_for_delivery' THEN 0 WHEN 'exception' THEN 1 ELSE 2 END,
             CASE WHEN eta IS NULL THEN 1 ELSE 0 END, eta LIMIT 6`).all(req.user.id);
  res.json({ packages: rows.map((p) => ({
    id: p.id, name: p.label || `${p.carrier.toUpperCase()} ${p.tracking_number}`,
    status: p.status, statusText: p.status_text, eta: p.eta
  })) });
});

api.post('/packages/:id/live-activity', premiumOnly, (req, res) => {
  const p = ownPackage(req, res);
  if (!p) return;
  if (!req.body?.pushToken) return res.status(400).json({ error: 'pushToken required' });
  registerLiveActivity(p.id, String(req.body.pushToken));
  res.json({ ok: true });
});

api.delete('/packages/:id/live-activity', premiumOnly, (req, res) => {
  const p = ownPackage(req, res);
  if (!p) return;
  removeLiveActivity(p.id);
  res.json({ ok: true });
});

// --- PREMIUM: USPS Informed Delivery (daily digest email forwarded to a private address) ---
api.get('/inbox', premiumOnly, (req, res) => {
  const row = db.prepare('SELECT fwd_verification FROM users WHERE id = ?').get(req.user.id);
  res.json({
    address: inboxAddress(req.user),
    verification: row?.fwd_verification ? JSON.parse(row.fwd_verification) : null
  });
});

api.get('/mail', premiumOnly, (req, res) => res.json(listMail(req.user.id)));

api.get('/mail/:id/image', premiumOnly, (req, res) => {
  const file = mailFilePath(req.user.id, Number(req.params.id));
  if (!file) return res.status(404).json({ error: 'not_found' });
  res.set('Cache-Control', 'private, max-age=86400').sendFile(path.resolve(file));
});

api.delete('/mail', premiumOnly, (req, res) => {
  deleteAllMail(req.user.id);
  res.json({ ok: true });
});

// Export full history as CSV (premium)
api.get('/export.csv', premiumOnly, (req, res) => {
  const rows = db.prepare(`
    SELECT p.carrier, p.tracking_number, p.label, e.ts, e.description, e.location
    FROM events e JOIN packages p ON p.id = e.package_id
    WHERE p.user_id = ? ORDER BY p.id, e.ts`).all(req.user.id);
  const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const csv = ['carrier,tracking_number,label,time,event,location',
    ...rows.map((r) => [r.carrier, r.tracking_number, r.label, r.ts, r.description, r.location].map(esc).join(','))
  ].join('\n');
  res.type('text/csv').send(csv);
});

app.use('/api', api);
app.get('/health', (_req, res) => res.json({ ok: true, version: VERSION }));

export { app };

if (process.env.NODE_ENV !== 'test') {
  const port = Number(process.env.PORT || 3000);
  app.listen(port, () => {
    console.log(`ParcelPal API on :${port}`);
    startPoller();
  });
}
