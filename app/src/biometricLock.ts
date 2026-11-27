// Pure lock logic (no native imports) so it can be unit-tested with node:test.

/** How long the app may stay in the background before it asks for Face ID again. */
export const LOCK_GRACE_MS = 30_000;

/**
 * Should the lock screen be shown?
 * - enabled: user turned on biometric lock
 * - backgroundedAt: timestamp when the app left the foreground (null = never / cold start)
 * - now: current time
 */
export function shouldLock(enabled: boolean, backgroundedAt: number | null, now: number, graceMs = LOCK_GRACE_MS): boolean {
  if (!enabled) return false;
  if (backgroundedAt == null) return true; // cold start
  return now - backgroundedAt >= graceMs;
}

export type BiometricKind = 'face' | 'fingerprint' | 'iris' | 'none';

/** Maps expo-local-authentication AuthenticationType values (1 fingerprint, 2 facial, 3 iris). */
export function pickKind(types: number[]): BiometricKind {
  if (types.includes(2)) return 'face';
  if (types.includes(1)) return 'fingerprint';
  if (types.includes(3)) return 'iris';
  return 'none';
}

export function biometricLabel(kind: BiometricKind, platform: string): string {
  if (kind === 'face') return platform === 'ios' ? 'Face ID' : 'Face unlock';
  if (kind === 'fingerprint') return platform === 'ios' ? 'Touch ID' : 'Fingerprint';
  if (kind === 'iris') return 'Iris unlock';
  return 'Device passcode';
}
