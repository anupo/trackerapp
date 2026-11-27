/** 0-23 -> "10 PM" */
export function formatHour(h: number): string {
  const hour12 = h % 12 === 0 ? 12 : h % 12;
  return `${hour12} ${h < 12 ? 'AM' : 'PM'}`;
}

/** Steps an hour value by +/-1 with wrap-around (23 + 1 = 0). */
export const stepHour = (h: number, delta: 1 | -1) => (h + delta + 24) % 24;

export type NotifyMode = 'all' | 'important' | 'off';
export const NOTIFY_LABELS: Record<NotifyMode, string> = {
  all: 'All updates',
  important: 'Important only',
  off: 'Muted'
};

/** Human-readable quiet hours summary, or null when off. */
export function describeQuietHours(start: number | null, end: number | null): string | null {
  if (start == null || end == null || start === end) return null;
  return `${formatHour(start)} to ${formatHour(end)}`;
}
