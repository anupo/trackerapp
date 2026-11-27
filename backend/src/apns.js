/**
 * Apple Push Notification service client, used only for iOS Live Activity updates.
 * Needs a token-based APNs key (.p8): APNS_KEY_ID, APNS_TEAM_ID, APNS_PRIVATE_KEY, APNS_BUNDLE_ID.
 */
import http2 from 'node:http2';
import { createPrivateKey, createSign } from 'node:crypto';

let transport = null; // injectable for tests
export function setApnsTransport(fn) { transport = fn; }

let cached = { jwt: null, at: 0 };
function providerToken() {
  if (cached.jwt && Date.now() - cached.at < 50 * 60_000) return cached.jwt; // APNs wants 20-60 min
  const enc = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const head = enc({ alg: 'ES256', kid: process.env.APNS_KEY_ID });
  const claims = enc({ iss: process.env.APNS_TEAM_ID, iat: Math.floor(Date.now() / 1000) });
  const key = createPrivateKey(String(process.env.APNS_PRIVATE_KEY || '').replace(/\\n/g, '\n'));
  const sig = createSign('SHA256').update(`${head}.${claims}`).sign({ key, dsaEncoding: 'ieee-p1363' }).toString('base64url');
  cached = { jwt: `${head}.${claims}.${sig}`, at: Date.now() };
  return cached.jwt;
}

export function liveActivityPayload(event, contentState) {
  return { aps: { timestamp: Math.floor(Date.now() / 1000), event, 'content-state': contentState } };
}

/** event: 'update' | 'end'. Returns the HTTP status from APNs. */
export async function sendLiveActivity(pushToken, event, contentState) {
  const payload = liveActivityPayload(event, contentState);
  if (transport) return transport(pushToken, payload);

  const host = process.env.APNS_ENV === 'development' ? 'https://api.sandbox.push.apple.com' : 'https://api.push.apple.com';
  const client = http2.connect(host);
  try {
    return await new Promise((resolve, reject) => {
      const req = client.request({
        ':method': 'POST',
        ':path': `/3/device/${pushToken}`,
        authorization: `bearer ${providerToken()}`,
        'apns-push-type': 'liveactivity',
        'apns-topic': `${process.env.APNS_BUNDLE_ID}.push-type.liveactivity`,
        'apns-priority': '10'
      });
      req.on('response', (h) => resolve(h[':status']));
      req.on('error', reject);
      req.end(JSON.stringify(payload));
    });
  } finally {
    client.close();
  }
}
