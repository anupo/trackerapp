import { db } from './db.js';
import { trackPackage } from './carriers/index.js';
import { refreshPackage } from './refresh.js';
import { checkStuck, sendDigests } from './alerts.js';
import { flushPending } from './notify.js';
import { canSpend } from './usage.js';
import { purgeOldMail } from './inbound.js';

let running = false;
const BACKOFF_MS = 30 * 60_000;
const GIVE_UP_UNKNOWN_MS = 21 * 86_400_000;

async function pool(items, limit, fn) {
  const queue = [...items];
  await Promise.all(
    Array.from({ length: limit }, async () => {
      while (queue.length) {
        const item = queue.shift();
        try { await fn(item); } catch (err) {
          console.error(`poll ${item[0].carrier} ${item[0].tracking_number}:`, err.message);
        }
      }
    })
  );
}

/**
 * One scheduler tick (runs every few minutes). Only packages that are DUE are checked,
 * identical tracking numbers are fetched once, and per-carrier daily budgets are enforced.
 */
export async function pollOnce(now = Date.now()) {
  if (running) return { skipped: true };
  running = true;
  const stats = { due: 0, calls: 0, skippedForBudget: 0 };
  try {
    const rows = db.prepare(`
      SELECT p.* FROM packages p JOIN users u ON u.id = p.user_id
      WHERE p.archived = 0 AND p.status != 'delivered' AND p.next_check_at <= ?
        AND u.premium = 1 AND (u.premium_expires_at IS NULL OR u.premium_expires_at > ?)
      ORDER BY CASE p.status WHEN 'out_for_delivery' THEN 0 ELSE 1 END, p.next_check_at
      LIMIT 500`).all(now, now);
    stats.due = rows.length;

    const groups = new Map();
    for (const r of rows) {
      const key = `${r.carrier}:${r.tracking_number}`;
      groups.set(key, [...(groups.get(key) || []), r]);
    }

    await pool([...groups.values()], 4, async (group) => {
      const first = group[0];
      const priority = group.some((r) => r.status === 'out_for_delivery') ? 'high' : 'normal';
      if (!canSpend(first.carrier, priority)) { stats.skippedForBudget++; return; }
      let result;
      try {
        stats.calls++;
        result = await trackPackage(first.tracking_number, first.carrier);
      } catch (err) {
        for (const r of group) {
          const stale = r.status === 'unknown' && now - r.created_at > GIVE_UP_UNKNOWN_MS;
          db.prepare('UPDATE packages SET next_check_at = ?, archived = ? WHERE id = ?')
            .run(now + BACKOFF_MS, stale ? 1 : 0, r.id);
        }
        throw err;
      }
      for (const r of group) await refreshPackage(r, { result });
    });

    await checkStuck();
    await sendDigests();
    await flushPending();
    purgeOldMail();
  } catch (err) {
    console.error('poll error', err.message);
  } finally {
    running = false;
  }
  return stats;
}

export function startPoller() {
  const minutes = Number(process.env.POLL_MINUTES || 5);
  setInterval(pollOnce, minutes * 60_000);
  console.log(`Scheduler tick every ${minutes} min (per-package intervals are adaptive)`);
}
