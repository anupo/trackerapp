import { randomBytes, timingSafeEqual } from 'node:crypto';
import { db } from '../db.js';
import { verifyJwt } from './jwt.js';
import { deleteAllMail } from '../inbound.js';

const PROVIDERS = {
  apple: {
    jwksUrl: 'https://appleid.apple.com/auth/keys',
    issuers: ['https://appleid.apple.com'],
    audiences: () => (process.env.APPLE_AUDIENCES || 'com.example.parcelpal').split(',')
  },
  google: {
    jwksUrl: 'https://www.googleapis.com/oauth2/v3/certs',
    issuers: ['https://accounts.google.com', 'accounts.google.com'],
    audiences: () => (process.env.GOOGLE_CLIENT_IDS || '').split(',').filter(Boolean)
  }
};

/** Verifies an Apple/Google ID token and returns the stable identity { provider, sub, email }. */
export async function verifyIdentity(provider, idToken) {
  const p = PROVIDERS[provider];
  if (!p) throw Object.assign(new Error('Unknown sign-in provider'), { status: 400 });
  const payload = await verifyJwt(idToken, { jwksUrl: p.jwksUrl, issuers: p.issuers, audiences: p.audiences() });
  return { provider, sub: payload.sub, email: payload.email || null };
}

/** Attaches a sign-in identity to the current (anonymous) account. */
export function linkIdentity(userId, provider, sub) {
  const existing = db.prepare('SELECT user_id FROM identities WHERE provider = ? AND sub = ?').get(provider, sub);
  if (!existing) {
    db.prepare('INSERT INTO identities (provider, sub, user_id, created_at) VALUES (?, ?, ?, ?)')
      .run(provider, sub, userId, Date.now());
    return { status: 'linked' };
  }
  return { status: existing.user_id === userId ? 'already' : 'exists' };
}

export function createSession(userId) {
  const token = randomBytes(24).toString('hex');
  db.prepare('INSERT INTO sessions (token, user_id, created_at) VALUES (?, ?, ?)').run(token, userId, Date.now());
  return token;
}

/** Restores an existing account on a new device: returns a fresh session for it. */
export function signInWithIdentity(provider, sub) {
  const row = db.prepare('SELECT user_id FROM identities WHERE provider = ? AND sub = ?').get(provider, sub);
  return row ? { userId: row.user_id, token: createSession(row.user_id) } : null;
}

export function linkedProviders(userId) {
  return db.prepare('SELECT provider FROM identities WHERE user_id = ?').all(userId).map((r) => r.provider);
}

export function tokenOk(user, token) {
  if (!user || !token) return false;
  const a = Buffer.from(token);
  const b = Buffer.from(user.token);
  if (a.length === b.length && timingSafeEqual(a, b)) return true;
  return !!db.prepare('SELECT 1 FROM sessions WHERE token = ? AND user_id = ?').get(token, user.id);
}

export function endSession(token) {
  db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
}

/** Permanently deletes the account and everything stored for it (required by the App Store). */
export function deleteAccount(userId) {
  deleteAllMail(userId);
  db.prepare('DELETE FROM users WHERE id = ?').run(userId); // cascades to packages, events, sessions, identities...
}
