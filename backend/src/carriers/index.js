import * as fedex from './fedex.js';
import * as ups from './ups.js';
import * as usps from './usps.js';
import { recordCall } from './../usage.js';

const adapters = { fedex, ups, usps };

export function detectCarrier(raw) {
  const n = String(raw || '').replace(/[\s-]/g, '').toUpperCase();
  if (/^1Z[0-9A-Z]{16}$/.test(n)) return 'ups';
  if (/^[A-Z]{2}\d{9}US$/.test(n)) return 'usps';
  if (/^(92|93|94|95)\d{18,24}$/.test(n)) return 'usps';
  if (/^96\d{20}$/.test(n)) return 'fedex';
  if (/^(\d{12}|\d{15}|\d{20})$/.test(n)) return 'fedex';
  return null;
}

export const normalizeNumber = (raw) => String(raw || '').replace(/[\s-]/g, '').toUpperCase();

export async function trackPackage(number, carrier) {
  const n = normalizeNumber(number);
  const c = carrier || detectCarrier(n);
  if (!c || !adapters[c]) {
    const e = new Error('Could not detect the carrier. Pick FedEx, UPS or USPS.');
    e.status = 400;
    throw e;
  }
  recordCall(c);
  return adapters[c].track(n);
}

// Free lookups: identical numbers within 2 minutes are served from memory (saves carrier quota).
const cache = new Map();
const CACHE_MS = 2 * 60_000;
export async function trackPackageCached(number, carrier, now = Date.now()) {
  const key = `${carrier || ''}:${normalizeNumber(number)}`;
  const hit = cache.get(key);
  if (hit && now - hit.at < CACHE_MS) return hit.result;
  const result = await trackPackage(number, carrier);
  cache.set(key, { at: now, result });
  if (cache.size > 500) cache.delete(cache.keys().next().value);
  return result;
}
