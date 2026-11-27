/** Local calendar day (YYYY-MM-DD) and hour (0-23) in an IANA timezone. Falls back to UTC. */
export function localParts(tz, date = new Date()) {
  try {
    const f = new Intl.DateTimeFormat('en-CA', {
      timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23'
    });
    const p = Object.fromEntries(f.formatToParts(date).map((x) => [x.type, x.value]));
    return { day: `${p.year}-${p.month}-${p.day}`, hour: Number(p.hour) };
  } catch {
    return localParts('UTC', date);
  }
}
