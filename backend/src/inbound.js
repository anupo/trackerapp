/**
 * USPS Informed Delivery support.
 *
 * USPS has no consumer API for Informed Delivery (its Informed Delivery API is for mailers
 * and shippers). The consumer product is the Daily Digest email, so the user forwards that
 * email to a private per-user address and we parse it here. The inbound provider
 * (Postmark inbound JSON format) POSTs each forwarded email to /webhooks/inbound-email.
 */
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { mkdirSync, writeFileSync, existsSync, rmSync, unlinkSync } from 'node:fs';
import path from 'node:path';
import { db } from './db.js';
import { isPremium } from './premium.js';
import { refreshPackage } from './refresh.js';
import { notifyUser } from './notify.js';
import { localParts } from './time.js';
import { parseOrderEmail, stripTags } from './orders.js';

const dataDir = () => process.env.DATA_DIR || './data';
const MAX_PIECES = 30;
const MAX_IMAGE_BYTES = 3 * 1024 * 1024;
const MIN_IMAGE_BYTES = 4000; // skips logos, spacers and tracking pixels
export const RETENTION_DAYS = 30;

const USPS_NUMBER_PATTERNS = [/\b9[2-5]\d{18,24}\b/g, /\b[A-Z]{2}\d{9}US\b/g];

const attr = (tag, name) => tag.match(new RegExp(`${name}\\s*=\\s*["']([^"']*)["']`, 'i'))?.[1] ?? '';

/** Pure parser: Daily Digest email -> tracking numbers and mail piece images. */
export function parseDigest({ html = '', text = '', attachments = [] }) {
  const haystack = `${stripTags(html)} ${text}`;
  const tracking = new Set();
  for (const re of USPS_NUMBER_PATTERNS) for (const m of haystack.matchAll(re)) tracking.add(m[0]);

  const byCid = new Map();
  for (const a of attachments) {
    if (a.ContentID) byCid.set(a.ContentID.replace(/[<>]/g, '').toLowerCase(), a);
  }

  const pieces = [];
  for (const tag of html.match(/<img\b[^>]*>/gi) || []) {
    const src = attr(tag, 'src');
    const alt = attr(tag, 'alt');
    if (!src.toLowerCase().startsWith('cid:')) continue;
    const a = byCid.get(src.slice(4).toLowerCase());
    if (!a || !/^image\/(jpeg|png|gif)/i.test(a.ContentType || '')) continue;
    if (/logo|usps|informed delivery|banner/i.test(`${alt} ${a.Name || ''}`)) continue;
    const buffer = Buffer.from(a.Content || '', 'base64');
    if (buffer.length < MIN_IMAGE_BYTES || buffer.length > MAX_IMAGE_BYTES) continue;
    const ext = /png/i.test(a.ContentType) ? 'png' : /gif/i.test(a.ContentType) ? 'gif' : 'jpg';
    const sender = alt && !/scan|image|mail ?piece|photo/i.test(alt) ? alt.slice(0, 80) : null;
    pieces.push({ buffer, ext, sender });
    if (pieces.length >= MAX_PIECES) break;
  }
  return { tracking: [...tracking], pieces };
}

export function inboxAddress(user) {
  let key = user.inbox_key;
  if (!key) {
    key = randomBytes(8).toString('hex');
    db.prepare('UPDATE users SET inbox_key = ? WHERE id = ?').run(key, user.id);
  }
  return `${key}@${process.env.INBOUND_DOMAIN || 'inbound.example.com'}`;
}

function recipientKey(payload) {
  const raw = payload.OriginalRecipient || payload.ToFull?.[0]?.Email || payload.To || '';
  return (raw.match(/([A-Za-z0-9._+-]+)@/)?.[1] || '').toLowerCase();
}

function saveImage(userId, piece) {
  const hash = createHash('sha256').update(piece.buffer).digest('hex').slice(0, 24);
  const rel = `${userId}/${hash}.${piece.ext}`;
  if (db.prepare('SELECT 1 FROM mail_pieces WHERE user_id = ? AND file = ?').get(userId, rel)) return null; // re-forwarded digest
  mkdirSync(path.join(dataDir(), 'mail', userId), { recursive: true });
  writeFileSync(path.join(dataDir(), 'mail', rel), piece.buffer);
  return rel;
}

/** Processes one inbound email payload. Returns a small summary (also handy for tests). */
export async function handleInbound(payload) {
  const user = db.prepare('SELECT * FROM users WHERE inbox_key = ?').get(recipientKey(payload));
  if (!user) return { ok: false, reason: 'unknown_recipient' };

  const from = (payload.FromFull?.Email || payload.From || '').toLowerCase();
  const subject = payload.Subject || '';
  const html = payload.HtmlBody || '';
  const text = payload.TextBody || '';

  // Gmail asks the user to confirm a forwarding address: surface the code/link in the app.
  if (/forwarding-noreply@google\.com/.test(from) || /forwarding confirmation/i.test(subject)) {
    const code = `${text} ${stripTags(html)}`.match(/\b\d{9}\b/)?.[0] || null;
    const link = `${text} ${html}`.match(/https:\/\/mail-settings\.google\.com\/mail\/[^\s"'<>]+/)?.[0] || null;
    db.prepare('UPDATE users SET fwd_verification = ? WHERE id = ?').run(JSON.stringify({ code, link }), user.id);
    return { ok: true, kind: 'verification' };
  }

  const isUspsDigest = /usps\.com|informeddelivery/i.test(from) || /informed delivery|daily digest/i.test(subject);

  // Any other forwarded email: look for carrier tracking numbers (Amazon, Walmart, Etsy... shipping emails).
  if (!isUspsDigest) {
    const found = parseOrderEmail({ subject, html, text });
    if (!found.length) return { ok: true, kind: 'ignored' };
    if (!isPremium(user)) return { ok: true, kind: 'not_premium' };
    const retailer = (payload.FromName || from.split('@')[1] || 'Order').replace(/["<>]/g, '').slice(0, 40);
    const added = await addTracked(user, found, retailer);
    if (added) {
      await notifyUser(user, {
        title: '📦 New package found',
        body: `${added} new package${added > 1 ? 's' : ''} from ${retailer}`,
        data: {}
      });
    }
    return { ok: true, kind: 'order', packages: added };
  }
  if (!isPremium(user)) return { ok: true, kind: 'not_premium' };

  const { tracking, pieces } = parseDigest({ html, text, attachments: payload.Attachments || [] });
  const day = localParts(user.tz).day;

  let storedPieces = 0;
  for (const p of pieces) {
    const rel = saveImage(user.id, p);
    if (!rel) continue;
    db.prepare('INSERT INTO mail_pieces (user_id, day, sender, file, created_at) VALUES (?, ?, ?, ?, ?)')
      .run(user.id, day, p.sender, rel, Date.now());
    storedPieces++;
  }

  const newPackages = await addTracked(user, tracking.map((n) => ({ trackingNumber: n, carrier: 'usps' })), null);

  db.prepare('UPDATE users SET fwd_verification = NULL WHERE id = ?').run(user.id);

  if (storedPieces || newPackages) {
    const parts = [];
    if (storedPieces) parts.push(`${storedPieces} mail piece${storedPieces > 1 ? 's' : ''}`);
    if (newPackages) parts.push(`${newPackages} new package${newPackages > 1 ? 's' : ''}`);
    await notifyUser(user, { title: '📬 Informed Delivery', body: `Today: ${parts.join(' and ')}`, data: { screen: 'mail' } });
  }
  return { ok: true, kind: 'digest', pieces: storedPieces, packages: newPackages };
}

/** Adds packages found in an email (skipping ones already saved) and does a first fetch. */
async function addTracked(user, items, label) {
  let added = 0;
  for (const { trackingNumber, carrier } of items) {
    const info = db.prepare(
      'INSERT OR IGNORE INTO packages (user_id, tracking_number, carrier, label, created_at) VALUES (?, ?, ?, ?, ?)'
    ).run(user.id, trackingNumber, carrier, label, Date.now());
    if (!info.changes) continue;
    added++;
    const pkg = db.prepare('SELECT * FROM packages WHERE user_id = ? AND tracking_number = ?').get(user.id, trackingNumber);
    await refreshPackage(pkg, { notify: false }).catch(() => {}); // may not be scannable yet; the scheduler retries
  }
  return added;
}

export async function inboundRoute(req, res) {
  const given = Buffer.from(String(req.query.secret || ''));
  const want = Buffer.from(process.env.INBOUND_SECRET || '');
  if (!want.length || given.length !== want.length || !timingSafeEqual(given, want)) {
    return res.status(401).json({ error: 'unauthorized' });
  }
  try {
    res.json(await handleInbound(req.body || {}));
  } catch (err) {
    console.error('inbound failed', err.message);
    res.status(200).json({ ok: false }); // 200 so the provider does not retry forever
  }
}

// --- storage helpers used by the API routes ---
export const listMail = (userId, days = 14) =>
  db.prepare(`SELECT id, day, sender FROM mail_pieces WHERE user_id = ? AND created_at > ? ORDER BY day DESC, id ASC`)
    .all(userId, Date.now() - days * 86_400_000);

export function mailFilePath(userId, id) {
  const row = db.prepare('SELECT file FROM mail_pieces WHERE id = ? AND user_id = ?').get(id, userId);
  const p = row && path.join(dataDir(), 'mail', row.file);
  return p && existsSync(p) ? p : null;
}

export function deleteAllMail(userId) {
  db.prepare('DELETE FROM mail_pieces WHERE user_id = ?').run(userId);
  rmSync(path.join(dataDir(), 'mail', userId), { recursive: true, force: true });
}

/** Mail images are deleted after RETENTION_DAYS. */
export function purgeOldMail() {
  const old = db.prepare('SELECT id, file FROM mail_pieces WHERE created_at < ?')
    .all(Date.now() - RETENTION_DAYS * 86_400_000);
  for (const r of old) {
    try { unlinkSync(path.join(dataDir(), 'mail', r.file)); } catch { /* already gone */ }
    db.prepare('DELETE FROM mail_pieces WHERE id = ?').run(r.id);
  }
  return old.length;
}
