import { db } from './db.js';
import { sendLiveActivity } from './apns.js';

export function registerLiveActivity(packageId, pushToken) {
  db.prepare(`INSERT INTO live_activities (package_id, push_token, created_at) VALUES (?, ?, ?)
              ON CONFLICT(package_id) DO UPDATE SET push_token = excluded.push_token`).run(packageId, pushToken, Date.now());
}

export const removeLiveActivity = (packageId) =>
  db.prepare('DELETE FROM live_activities WHERE package_id = ?').run(packageId);

/** Pushes the new state to the Lock Screen / Dynamic Island. Ends the activity once delivered. */
export async function pushLiveUpdate(packageId, { status, statusText, eta }) {
  const row = db.prepare('SELECT push_token FROM live_activities WHERE package_id = ?').get(packageId);
  if (!row) return null;
  const event = status === 'delivered' ? 'end' : 'update';
  const code = await sendLiveActivity(row.push_token, event, { status, statusText, eta: eta ?? null });
  if (event === 'end' || code === 410 || code === 400) removeLiveActivity(packageId); // finished or token expired
  return code;
}
