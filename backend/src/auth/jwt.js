/** Minimal RS256 JWT verification (Apple and Google ID tokens) using only node:crypto. */
import { createPublicKey, createVerify } from 'node:crypto';

const b64 = (s) => Buffer.from(s, 'base64url');
const jwksCache = new Map(); // url -> { keys, exp }

async function getKeys(url, force = false) {
  const hit = jwksCache.get(url);
  if (!force && hit && hit.exp > Date.now()) return hit.keys;
  const res = await fetch(url);
  if (!res.ok) throw Object.assign(new Error('Could not load signing keys'), { status: 502 });
  const { keys } = await res.json();
  jwksCache.set(url, { keys, exp: Date.now() + 60 * 60_000 });
  return keys;
}

const fail = (msg) => Object.assign(new Error(msg), { status: 401 });

export async function verifyJwt(token, { jwksUrl, issuers, audiences, now = Date.now() }) {
  const parts = String(token || '').split('.');
  if (parts.length !== 3) throw fail('Malformed token');
  let header, payload;
  try {
    header = JSON.parse(b64(parts[0]));
    payload = JSON.parse(b64(parts[1]));
  } catch { throw fail('Malformed token'); }
  if (header.alg !== 'RS256') throw fail('Unsupported token algorithm');

  let jwk = (await getKeys(jwksUrl)).find((k) => k.kid === header.kid);
  if (!jwk) jwk = (await getKeys(jwksUrl, true)).find((k) => k.kid === header.kid); // key rotation
  if (!jwk) throw fail('Unknown signing key');

  const ok = createVerify('RSA-SHA256').update(`${parts[0]}.${parts[1]}`)
    .verify(createPublicKey({ key: jwk, format: 'jwk' }), b64(parts[2]));
  if (!ok) throw fail('Bad token signature');

  if (!issuers.includes(payload.iss)) throw fail('Wrong token issuer');
  const aud = [].concat(payload.aud || []);
  if (!aud.some((a) => audiences.includes(a))) throw fail('Wrong token audience');
  if (!payload.exp || payload.exp * 1000 < now) throw fail('Token expired');
  if (!payload.sub) throw fail('Token has no subject');
  return payload;
}
