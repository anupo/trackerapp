import * as LocalAuthentication from 'expo-local-authentication';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { biometricLabel, pickKind } from './biometricLock';

const KEY = 'parcelpal_biometric_lock';

export async function isLockEnabled(): Promise<boolean> {
  try { return (await SecureStore.getItemAsync(KEY)) === '1'; } catch { return false; }
}

export async function setLockEnabled(on: boolean): Promise<void> {
  if (on) await SecureStore.setItemAsync(KEY, '1');
  else await SecureStore.deleteItemAsync(KEY);
}

/** True when the device has Face ID / Touch ID / fingerprint (or a passcode fallback) set up. */
export async function biometricsAvailable(): Promise<boolean> {
  try {
    // isEnrolledAsync is true for biometrics; securityLevel > NONE also covers a passcode-only device.
    return (await LocalAuthentication.hasHardwareAsync()) && (await LocalAuthentication.isEnrolledAsync());
  } catch { return false; }
}

export async function biometricName(): Promise<string> {
  try {
    const types = await LocalAuthentication.supportedAuthenticationTypesAsync();
    return biometricLabel(pickKind(types), Platform.OS);
  } catch { return 'Face ID'; }
}

/** Prompts the user. Falls back to the device passcode if biometrics fail (disableDeviceFallback: false). */
export async function authenticate(reason = 'Unlock ParcelPal'): Promise<boolean> {
  try {
    const r = await LocalAuthentication.authenticateAsync({
      promptMessage: reason,
      fallbackLabel: 'Use passcode',
      disableDeviceFallback: false
    });
    return r.success;
  } catch { return false; }
}
