import { detectCarrier } from './carriers/index.js';

export const stripTags = (html) =>
  html.replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ');

// Distinctive formats are accepted as-is. Bare 12/15-digit numbers (FedEx) match too many
// things (order numbers, phone numbers), so they need the word "track..." just before them.
const DISTINCT = [/\b1Z[0-9A-Z]{16}\b/g, /\b[A-Z]{2}\d{9}US\b/g, /\b9[2-5]\d{18,24}\b/g, /\b96\d{20}\b/g];
const BARE = [/\b\d{12}\b/g, /\b\d{15}\b/g];

/** Finds carrier tracking numbers in a shipping-confirmation email (Amazon, Walmart, Etsy...). */
export function parseOrderEmail({ subject = '', html = '', text = '' }) {
  const body = `${subject} ${stripTags(html)} ${text}`;
  const found = new Map();
  const add = (number) => {
    const carrier = detectCarrier(number);
    if (carrier && !found.has(number)) found.set(number, { trackingNumber: number, carrier });
  };
  for (const re of DISTINCT) for (const m of body.matchAll(re)) add(m[0]);
  for (const re of BARE) {
    for (const m of body.matchAll(re)) {
      const before = body.slice(Math.max(0, m.index - 60), m.index);
      if (/track/i.test(before) && /fedex/i.test(body)) add(m[0]);
    }
  }
  return [...found.values()];
}
