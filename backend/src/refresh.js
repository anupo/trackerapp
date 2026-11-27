import { db } from './db.js';
import { trackPackage } from './carriers/index.js';
import { notifyUser, IMPORTANT_STATUSES } from './notify.js';
import { etaChange, formatDay } from './eta.js';
import { nextCheckDelay } from './schedule.js';
import { pushLiveUpdate } from './live.js';

const insertEvent = db.prepare(
  'INSERT OR IGNORE INTO events (package_id, ts, description, location) VALUES (?, ?, ?, ?)'
);
const updatePkg = db.prepare(
  'UPDATE packages SET status = ?, status_text = ?, eta = ?, last_checked = ?, next_check_at = ? WHERE id = ?'
);

/**
 * Re-checks one saved package: stores new history events, schedules the next check,
 * and notifies on status changes and delivery-date changes (respecting quiet hours and
 * the package's notification rule).
 * - notify:false is used for the first fetch right after a package is added.
 * - result lets the poller pass in a tracking result it already fetched (shared by several users).
 */
export async function refreshPackage(pkg, { notify = true, result = null } = {}) {
  const res = result ?? await trackPackage(pkg.tracking_number, pkg.carrier);

  let added = 0;
  db.transaction(() => {
    for (const e of res.events) {
      if (!e.ts) continue;
      added += insertEvent.run(pkg.id, e.ts, e.description, e.location || '').changes;
    }
    const lastTs = db.prepare('SELECT MAX(ts) AS ts FROM events WHERE package_id = ?').get(pkg.id)?.ts;
    const delay = nextCheckDelay({ status: res.status, eta: res.eta, lastEventTs: lastTs });
    updatePkg.run(res.status, res.statusText, res.eta, Date.now(), delay == null ? 0 : Date.now() + delay, pkg.id);
    if (added > 0) db.prepare('UPDATE packages SET stuck_alerted = 0 WHERE id = ?').run(pkg.id);
  })();

  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(pkg.user_id);
  const eta = etaChange(pkg.eta, res.eta, user?.tz);
  const statusChanged = res.status !== pkg.status || res.statusText !== pkg.status_text;
  const hasNews = (statusChanged || added > 0) && !(pkg.status === 'unknown' && added === 0);

  if (notify && user && (hasNews || eta)) {
    const name = pkg.label || `${pkg.carrier.toUpperCase()} ${pkg.tracking_number}`;
    let title = name;
    let body;
    if (hasNews) {
      body = res.statusText + (eta ? ` · now ${formatDay(eta.to)}` : '');
    } else {
      body = `Delivery moved ${eta.direction}: ${formatDay(eta.to)} (was ${formatDay(eta.from)})`;
    }
    const important = !!eta || (res.status !== pkg.status && IMPORTANT_STATUSES.has(res.status));
    await notifyUser(user, { title, body, data: { packageId: pkg.id } }, { importance: important ? 'important' : 'normal', pkg });
  }

  if (hasNews || eta) {
    await pushLiveUpdate(pkg.id, { status: res.status, statusText: res.statusText, eta: res.eta }).catch((e) =>
      console.error('live activity update failed', e.message));
  }
  return res;
}
