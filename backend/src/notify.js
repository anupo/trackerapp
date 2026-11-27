import { db } from './db.js';
import { sendPush } from './push.js';
import { localParts } from './time.js';

export const IMPORTANT_STATUSES = new Set(['out_for_delivery', 'delivered', 'exception']);

/** Quiet hours are local hours [start, end). Wraps past midnight (e.g. 22 -> 7). */
export function inQuietHours(user, now = new Date()) {
  const s = user?.quiet_start;
  const e = user?.quiet_end;
  if (s == null || e == null || s === e) return false;
  const h = localParts(user.tz, now).hour;
  return s < e ? h >= s && h < e : h >= s || h < e;
}

/** Per-package rule: 'all' | 'important' (out for delivery, delivered, exception, date change) | 'off'. */
export function packageAllows(pkg, importance) {
  const mode = pkg?.notify || 'all';
  if (mode === 'off') return false;
  if (mode === 'important') return importance === 'important';
  return true;
}

/** Single entry point for every push: applies per-package rules and quiet hours. */
export async function notifyUser(user, message, { importance = 'normal', pkg = null, now = new Date() } = {}) {
  if (!user?.push_token) return 'no_token';
  if (pkg && !packageAllows(pkg, importance)) return 'muted';
  if (inQuietHours(user, now)) {
    db.prepare('INSERT INTO pending_pushes (user_id, title, body, data, created_at) VALUES (?, ?, ?, ?, ?)')
      .run(user.id, message.title, message.body, JSON.stringify(message.data ?? {}), Date.now());
    return 'queued';
  }
  await sendPush(user.push_token, message);
  return 'sent';
}

/** Delivers pushes held during quiet hours once they end. More than 3 become one summary. */
export async function flushPending(now = new Date()) {
  const users = db.prepare('SELECT DISTINCT u.* FROM users u JOIN pending_pushes p ON p.user_id = u.id').all();
  for (const u of users) {
    if (inQuietHours(u, now)) continue;
    const rows = db.prepare('SELECT * FROM pending_pushes WHERE user_id = ? ORDER BY id').all(u.id);
    db.prepare('DELETE FROM pending_pushes WHERE user_id = ?').run(u.id);
    if (rows.length <= 3) {
      for (const r of rows) await sendPush(u.push_token, { title: r.title, body: r.body, data: JSON.parse(r.data || '{}') });
    } else {
      await sendPush(u.push_token, {
        title: `${rows.length} package updates`,
        body: rows.slice(-3).map((r) => r.title).join(', ') + '…',
        data: {}
      });
    }
  }
}
