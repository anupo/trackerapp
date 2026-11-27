import { localParts } from './time.js';

// ETAs without a timezone designator (e.g. UPS "2026-11-27T00:00:00") already are the local date.
const hasZone = (s) => /(Z|[+-]\d{2}:?\d{2})$/.test(s);

export function dayOf(eta, tz = 'UTC') {
  if (!eta) return null;
  if (!hasZone(eta) && /^\d{4}-\d{2}-\d{2}/.test(eta)) return eta.slice(0, 10);
  const t = Date.parse(eta);
  return Number.isNaN(t) ? null : localParts(tz, new Date(t)).day;
}

/** Returns { direction, from, to } when the estimated delivery DAY changed, otherwise null. */
export function etaChange(oldEta, newEta, tz = 'UTC') {
  const from = dayOf(oldEta, tz);
  const to = dayOf(newEta, tz);
  if (!from || !to || from === to) return null;
  return { direction: to > from ? 'later' : 'earlier', from, to };
}

export function formatDay(day) {
  return new Date(`${day}T12:00:00Z`).toLocaleDateString('en-US', {
    weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC'
  });
}
