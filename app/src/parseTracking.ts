/**
 * Pulls a tracking number out of raw barcode text.
 * Shipping labels encode more than the number (ZIP prefixes, service codes),
 * so we look for each carrier's known pattern inside the string.
 */
export function parseTracking(raw: string): string | null {
  const s = raw.replace(/[^0-9A-Za-z]/g, '').toUpperCase();

  const ups = s.match(/1Z[0-9A-Z]{16}/);
  if (ups) return ups[0];

  const s10 = s.match(/[A-Z]{2}\d{9}US/); // USPS international / registered
  if (s10) return s10[0];

  const fedexGround = s.match(/96\d{20}/);
  if (fedexGround) return fedexGround[0];

  const usps = s.match(/9[2-5]\d{20}/); // also found after the 420+ZIP prefix
  if (usps) return usps[0];

  if (/^\d{32}$/.test(s)) return s.slice(-12); // FedEx Express: number is the last 12 digits
  if (/^\d{34}$/.test(s)) return s.slice(-22); // FedEx Ground long barcode
  if (/^(\d{12}|\d{15})$/.test(s)) return s; // FedEx plain

  return null;
}

/**
 * Finds a tracking number inside free text (a shared email, SMS or web page).
 * Distinctive formats win over bare 12/15-digit FedEx numbers, which are easy to confuse with other numbers.
 */
export function findTrackingInText(text: string): string | null {
  const distinct = [/\b1Z[0-9A-Z]{16}\b/i, /\b[A-Z]{2}\d{9}US\b/i, /\b96\d{20}\b/, /\b9[2-5]\d{18,24}\b/];
  const bare = [/\b\d{15}\b/, /\b\d{12}\b/];
  const search = (s: string, list: RegExp[]) => {
    for (const re of list) {
      const m = s.match(re);
      if (m) return m[0].toUpperCase();
    }
    return null;
  };
  // Carriers often print numbers in groups ("9400 1118 9922 3197 4284 90"): try again with groups joined.
  const joined = text.replace(/(\d)[ -](?=\d)/g, '$1');
  return search(text, distinct) ?? search(joined, distinct) ?? search(text, bare);
}
