import { randomUUID } from 'node:crypto';
import { cachedToken, jsonFetch } from './util.js';

const base = () => process.env.UPS_BASE || 'https://wwwcie.ups.com';

async function token() {
  return cachedToken('ups', async () => {
    const basic = Buffer.from(`${process.env.UPS_CLIENT_ID}:${process.env.UPS_CLIENT_SECRET}`).toString('base64');
    const r = await jsonFetch(`${base()}/security/v1/oauth/token`, {
      method: 'POST',
      headers: { Authorization: `Basic ${basic}`, 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'client_credentials' })
    });
    return { token: r.access_token, expiresIn: Number(r.expires_in) || 14000 };
  });
}

function mapStatus(type = '', desc = '') {
  const t = type.toUpperCase();
  const d = desc.toLowerCase();
  if (['D', 'DO', 'DD'].includes(t)) return 'delivered';
  if (d.includes('out for delivery')) return 'out_for_delivery';
  if (t === 'X' || d.includes('exception') || d.includes('delay')) return 'exception';
  if (t === 'M' || t === 'MV' || d.includes('label created') || d.includes('shipper created')) return 'label_created';
  if (['I', 'P', 'O'].includes(t)) return 'in_transit';
  return 'unknown';
}

const fmtTs = (date, time) => {
  if (!date) return null;
  const d = `${date.slice(0, 4)}-${date.slice(4, 6)}-${date.slice(6, 8)}`;
  const t = time && time.length >= 4 ? `${time.slice(0, 2)}:${time.slice(2, 4)}:${time.slice(4, 6) || '00'}` : '00:00:00';
  return `${d}T${t}`;
};

export async function track(trackingNumber) {
  const t = await token();
  const r = await jsonFetch(
    `${base()}/api/track/v1/details/${encodeURIComponent(trackingNumber)}?locale=en_US&returnSignature=false`,
    { headers: { Authorization: `Bearer ${t}`, transId: randomUUID(), transactionSrc: 'parcelpal' } }
  );
  const pkg = r.trackResponse?.shipment?.[0]?.package?.[0];
  if (!pkg) {
    const e = new Error('UPS: tracking number not found');
    e.status = 404;
    throw e;
  }
  const activity = pkg.activity || [];
  const latest = activity[0] || {};
  const evs = activity.map((a) => ({
    ts: fmtTs(a.date, a.time),
    description: a.status?.description || 'Update',
    location: [a.location?.address?.city, a.location?.address?.stateProvince].filter(Boolean).join(', ')
  }));
  const eta = pkg.deliveryDate?.[0]?.date
    ? fmtTs(pkg.deliveryDate[0].date, pkg.deliveryTime?.endTime || '')
    : null;
  return {
    carrier: 'ups',
    trackingNumber,
    status: mapStatus(latest.status?.type, latest.status?.description),
    statusText: latest.status?.description || pkg.currentStatus?.description || 'Unknown',
    eta,
    events: evs
  };
}
