// Shared helpers: cached OAuth tokens and normalized status values.
const tokenCache = new Map();

export async function cachedToken(key, fetcher) {
  const hit = tokenCache.get(key);
  if (hit && hit.exp > Date.now() + 60_000) return hit.token;
  const { token, expiresIn } = await fetcher();
  tokenCache.set(key, { token, exp: Date.now() + expiresIn * 1000 });
  return token;
}

export function clearToken(key) {
  tokenCache.delete(key);
}

// Normalized statuses used across the app:
// label_created | in_transit | out_for_delivery | delivered | exception | unknown
export const STATUS_LABELS = {
  label_created: 'Label created',
  in_transit: 'In transit',
  out_for_delivery: 'Out for delivery',
  delivered: 'Delivered',
  exception: 'Delivery exception',
  unknown: 'Unknown'
};

export async function jsonFetch(url, opts = {}) {
  const res = await fetch(url, opts);
  const text = await res.text();
  let body;
  try { body = text ? JSON.parse(text) : {}; } catch { body = { raw: text }; }
  if (!res.ok) {
    const err = new Error(`HTTP ${res.status} from ${new URL(url).host}`);
    err.status = res.status;
    err.body = body;
    throw err;
  }
  return body;
}
