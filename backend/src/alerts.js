import { db } from './db.js';
import { notifyUser } from './notify.js';
import { localParts } from './time.js';

export { localParts };

const STUCK_HOURS = 48;
const DIGEST_HOUR = 8; // local time

const premiumSql = `u.premium = 1 AND (u.premium_expires_at IS NULL OR u.premium_expires_at > ?)`;
const nameOf = (p) => p.label || `${p.carrier.toUpperCase()} ${p.tracking_number}`;

/** Push once when an in-transit package has had no new scan for 48h. */
export async function checkStuck() {
  const rows = db.prepare(`
    SELECT p.*, (SELECT MAX(e.ts) FROM events e WHERE e.package_id = p.id) AS last_ts
    FROM packages p JOIN users u ON u.id = p.user_id
    WHERE p.archived = 0 AND p.status = 'in_transit' AND p.stuck_alerted = 0
      AND u.stuck_enabled = 1 AND ${premiumSql}
  `).all(Date.now());

  for (const p of rows) {
    const last = Date.parse(p.last_ts || '');
    if (!last || Date.now() - last < STUCK_HOURS * 3600_000) continue;
    const days = Math.floor((Date.now() - last) / 86_400_000);
    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(p.user_id);
    await notifyUser(user, {
      title: `${nameOf(p)} hasn't moved`,
      body: `No new scan in ${days} days. It may be delayed. Consider contacting ${p.carrier.toUpperCase()}.`,
      data: { packageId: p.id }
    }, { importance: 'important', pkg: p });
    db.prepare('UPDATE packages SET stuck_alerted = 1 WHERE id = ?').run(p.id);
  }
}

/** Morning summary at ~8am local time: what is arriving today. */
export async function sendDigests() {
  const users = db.prepare(`
    SELECT u.* FROM users u WHERE u.digest_enabled = 1 AND u.push_token IS NOT NULL AND ${premiumSql}
  `).all(Date.now());

  for (const u of users) {
    const { day, hour } = localParts(u.tz);
    if (hour < DIGEST_HOUR || hour >= DIGEST_HOUR + 3 || u.last_digest === day) continue;

    const pkgs = db.prepare(
      "SELECT * FROM packages WHERE user_id = ? AND archived = 0 AND status NOT IN ('delivered') AND notify != 'off'"
    ).all(u.id);
    const today = pkgs.filter((p) =>
      p.status === 'out_for_delivery' || (p.eta && localParts(u.tz, new Date(p.eta)).day === day));

    db.prepare('UPDATE users SET last_digest = ? WHERE id = ?').run(day, u.id);
    if (!today.length) continue;

    const names = today.slice(0, 3).map(nameOf).join(', ');
    const more = today.length > 3 ? ` +${today.length - 3} more` : '';
    await notifyUser(u, {
      title: `📦 ${today.length} package${today.length > 1 ? 's' : ''} arriving today`,
      body: names + more,
      data: {}
    });
  }
}
