import { db } from './db.js';

const ENTITLEMENT = () => process.env.REVENUECAT_ENTITLEMENT || 'premium';

export { isPremium } from './premium.js';

export function setPremium(userId, active, expiresAtMs = null) {
  db.prepare('UPDATE users SET premium = ?, premium_expires_at = ? WHERE id = ?')
    .run(active ? 1 : 0, expiresAtMs, userId);
}

// Ask RevenueCat directly, so the app can unlock immediately after purchase.
export async function syncFromRevenueCat(userId) {
  const res = await fetch(`https://api.revenuecat.com/v1/subscribers/${encodeURIComponent(userId)}`, {
    headers: { Authorization: `Bearer ${process.env.REVENUECAT_SECRET_KEY}` }
  });
  if (!res.ok) throw new Error(`RevenueCat HTTP ${res.status}`);
  const { subscriber } = await res.json();
  const ent = subscriber?.entitlements?.[ENTITLEMENT()];
  const expires = ent?.expires_date ? Date.parse(ent.expires_date) : null;
  const active = !!ent && (!expires || expires > Date.now());
  setPremium(userId, active, expires);
  return active;
}

// RevenueCat webhook: https://www.revenuecat.com/docs/integrations/webhooks
export function handleWebhook(req, res) {
  if (req.get('authorization') !== process.env.REVENUECAT_WEBHOOK_AUTH) {
    return res.status(401).json({ error: 'unauthorized' });
  }
  const ev = req.body?.event;
  if (!ev?.app_user_id) return res.json({ ok: true });
  const grant = ['INITIAL_PURCHASE', 'RENEWAL', 'PRODUCT_CHANGE', 'UNCANCELLATION', 'NON_RENEWING_PURCHASE'];
  if (grant.includes(ev.type)) setPremium(ev.app_user_id, true, ev.expiration_at_ms || null);
  if (ev.type === 'EXPIRATION') setPremium(ev.app_user_id, false, null);
  // CANCELLATION keeps access until the paid period ends (expiration_at_ms already stored).
  res.json({ ok: true });
}
