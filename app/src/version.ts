/** Compares "1.2.3" style versions. Returns <0, 0 or >0. Missing parts count as 0. */
export function compareVersions(a: string, b: string): number {
  const pa = a.split('.').map((n) => parseInt(n, 10) || 0);
  const pb = b.split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d !== 0) return d;
  }
  return 0;
}

/** True when the installed app is older than the minimum the server supports. */
export const isOutdated = (installed: string, minimum: string) => compareVersions(installed, minimum) < 0;
