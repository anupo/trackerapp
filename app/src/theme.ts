export const colors = {
  bg: '#f6f7fb',
  card: '#ffffff',
  text: '#111827',
  muted: '#6b7280',
  primary: '#2563eb',
  border: '#e5e7eb',
  ok: '#16a34a',
  warn: '#d97706',
  bad: '#dc2626'
};

export const statusColor = (s: string) =>
  s === 'delivered' ? colors.ok :
  s === 'exception' ? colors.bad :
  s === 'out_for_delivery' ? colors.warn :
  colors.primary;

export const statusLabel: Record<string, string> = {
  label_created: 'Label created',
  in_transit: 'In transit',
  out_for_delivery: 'Out for delivery',
  delivered: 'Delivered',
  exception: 'Exception',
  unknown: 'Unknown'
};
