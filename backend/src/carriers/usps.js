import { cachedToken, jsonFetch } from './util.js';

const base = () => process.env.USPS_BASE || 'https://apis.usps.com';

async function token() {
  return cachedToken('usps', async () => {
    const r = await jsonFetch(`${base()}/oauth2/v3/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        grant_type: 'client_credentials',
        client_id: process.env.USPS_CLIENT_ID,
        client_secret: process.env.USPS_CLIENT_SECRET
      })
    });
    return { token: r.access_token, expiresIn: Number(r.expires_in) || 3600 };
  });
}

function mapStatus(category = '', summary = '') {
  const c = category.toLowerCase();
  const s = summary.toLowerCase();
  if (c.includes('delivered') || s.startsWith('your item was delivered')) return 'delivered';
  if (c.includes('out for delivery') || s.includes('out for delivery')) return 'out_for_delivery';
  if (c.includes('alert') || c.includes('exception') || s.includes('unable to deliver') || s.includes('delay')) return 'exception';
  if (c.includes('pre-shipment') || s.includes('label created') || s.includes('shipping label')) return 'label_created';
  if (c.includes('transit') || c.includes('accepted') || c.includes('arrived')) return 'in_transit';
  return 'unknown';
}

export async function track(trackingNumber) {
  const t = await token();
  const r = await jsonFetch(
    `${base()}/tracking/v3/tracking/${encodeURIComponent(trackingNumber)}?expand=DETAIL`,
    { headers: { Authorization: `Bearer ${t}`, Accept: 'application/json' } }
  );
  if (!r || (!r.statusCategory && !r.trackingEvents)) {
    const e = new Error('USPS: tracking number not found');
    e.status = 404;
    throw e;
  }
  const events = (r.trackingEvents || []).map((e) => ({
    ts: e.eventTimestamp,
    description: e.eventType || 'Update',
    location: [e.eventCity, e.eventState].filter(Boolean).join(', ')
  }));
  return {
    carrier: 'usps',
    trackingNumber,
    status: mapStatus(r.statusCategory, r.statusSummary),
    statusText: r.statusSummary || r.status || r.statusCategory || 'Unknown',
    eta: r.expectedDeliveryTimeStamp || r.expectedDeliveryDate || null,
    events
  };
}
