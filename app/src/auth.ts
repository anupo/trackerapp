import { Alert } from 'react-native';
import { api, ApiError, Provider, setCreds, clearCreds } from './api';
import { switchUser } from './purchases';

export type SignInResult = 'linked' | 'already' | 'restored' | 'cancelled';

const confirm = (title: string, message: string, ok: string) =>
  new Promise<boolean>((resolve) =>
    Alert.alert(title, message, [
      { text: 'Cancel', style: 'cancel', onPress: () => resolve(false) },
      { text: ok, onPress: () => resolve(true) }
    ]));

/**
 * Backs up this device's account (first sign-in) or restores an existing one (sign-in on a new device).
 * Restoring replaces the anonymous account that was created on this device.
 */
export async function completeSignIn(provider: Provider, idToken: string): Promise<SignInResult> {
  try {
    return (await api.linkIdentity(provider, idToken)).status;
  } catch (e) {
    if (!(e instanceof ApiError) || e.status !== 409) throw e;
  }
  const ok = await confirm(
    'Restore your account?',
    'This sign-in already has a ParcelPal account. Switch to it? Anything saved only on this device will be left behind.',
    'Restore'
  );
  if (!ok) return 'cancelled';
  const creds = await api.signIn(provider, idToken);
  await setCreds(creds);
  await switchUser(creds.userId);
  return 'restored';
}

export async function signOutThisDevice() {
  await api.signOut().catch(() => {});
  await clearCreds();
}

export async function deleteMyAccount() {
  await api.deleteAccount();
  await clearCreds();
}
