const MIN = 60_000;
const HOUR = 60 * MIN;

/**
 * How long to wait before checking a package again (null = stop checking).
 * Packages that are about to arrive are checked often; quiet ones rarely.
 * This keeps us inside the carriers' daily API quotas as users grow.
 */
export function nextCheckDelay({ status, eta, lastEventTs, now = Date.now() }) {
  switch (status) {
    case 'delivered': return null;
    case 'out_for_delivery': return 15 * MIN;
    case 'exception': return HOUR;
    case 'label_created': return 6 * HOUR;
    case 'in_transit': {
      const etaMs = Date.parse(eta || '');
      if (!Number.isNaN(etaMs) && etaMs - now < 24 * HOUR && etaMs - now > -12 * HOUR) return 30 * MIN;
      const last = Date.parse(lastEventTs || '');
      if (!Number.isNaN(last) && now - last > 72 * HOUR) return 4 * HOUR;
      return HOUR;
    }
    default: return 2 * HOUR;
  }
}
