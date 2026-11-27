import { db } from './db.js';

export const dayKey = (d = new Date()) => d.toISOString().slice(0, 10);

export function recordCall(carrier) {
  db.prepare(`INSERT INTO api_usage (day, carrier, calls) VALUES (?, ?, 1)
              ON CONFLICT(day, carrier) DO UPDATE SET calls = calls + 1`).run(dayKey(), carrier);
}

export const callsToday = (carrier) =>
  db.prepare('SELECT calls FROM api_usage WHERE day = ? AND carrier = ?').get(dayKey(), carrier)?.calls ?? 0;

// Daily budgets. FedEx documents a default of 100K Track calls/day per project, so we stay at 80%.
// UPS and USPS limits depend on your account: set the *_DAILY_BUDGET env vars from your dashboards.
const DEFAULTS = { fedex: 80_000, ups: 20_000, usps: 10_000 };
export const budgetFor = (carrier) => Number(process.env[`${carrier.toUpperCase()}_DAILY_BUDGET`] || DEFAULTS[carrier] || 10_000);

/** Normal checks stop at 90% of budget; only high-priority (out for delivery) checks use the rest. */
export function canSpend(carrier, priority = 'normal') {
  const used = callsToday(carrier);
  const budget = budgetFor(carrier);
  if (used >= budget) return false;
  if (used >= budget * 0.9) return priority === 'high';
  return true;
}
