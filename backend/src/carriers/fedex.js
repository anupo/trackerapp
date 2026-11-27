import { cachedToken, jsonFetch } from './util.js';

const base = () => process.env.FEDEX_BASE || 'https://apis-sandbox.fedex.com';

async function token() {
  return cachedToken('fedex', async () => {
    const r = await jsonFetch(`${base()}/oauth/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'client_credentials',
        client_id: process.env.FEDEX_CLIENT_ID,
        client_secret: process.env.FEDEX_CLIENT_SECRET
      })
    });
    return { token: r.access_token, expiresIn: r.expires_in || 3600 };
  });
}

function mapStatus(code = '', desc = '') {
  const c = code.toUpperCase();
  const d = desc.toLowerCase();
  if (c === 'DL') return 'delivered';
  if (c === 'OD') return 'out_for_delivery';
  if (['DE', 'SE', 'CD'].includes(c) || d.includes('exception') || d.includes('delay')) return 'exception';
  if (c === 'OC' || d.includes('label created') || d.includes('shipment information sent')) return 'label_created';
  if (['IT', 'PU', 'AR', 'DP', 'IX', 'FD', 'AF', 'HL'].includes(c)) return 'in_transit';
  return d.includes('transit') ? 'in_transit' : 'unknown';
}

export async function track(trackingNumber) {
  const t = await token();
  const r = await jsonFetch(`${base()}/track/v1/trackingnumbers`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${t}`, 'Content-Type': 'application/json', 'X-locale': 'en_US' },
    body: JSON.stringify({
      includeDetailedScans: true,
      trackingInfo: [{ trackingNumberInfo: { trackingNumber } }]
    })
  });
  const res = r.output?.completeTrackResults?.[0]?.trackResults?.[0];
  if (!res || res.error) {
    const e = new Error(res?.error?.message || 'FedEx: tracking number not found');
    e.status = 404;
    throw e;
  }
  const latest = res.latestStatusDetail || {};
  const eta =
    res.estimatedDeliveryTimeWindow?.window?.ends ||
    res.dateAndTimes?.find((d) => d.type === 'ESTIMATED_DELIVERY')?.dateTime ||
    null;
  const events = (res.scanEvents || []).map((s) => ({
    ts: s.date,
    description: s.eventDescription,
    location: [s.scanLocation?.city, s.scanLocation?.stateOrProvinceCode].filter(Boolean).join(', ')
  }));
  return {
    carrier: 'fedex',
    trackingNumber,
    status: mapStatus(latest.code, latest.description),
    statusText: latest.description || 'Unknown',
    eta,
    events
  };
}
