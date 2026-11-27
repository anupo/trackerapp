import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

// Keychain/Keystore on phones. SecureStore doesn't exist on web, so the browser preview uses localStorage
// (preview only: never ship real credentials this way).
const web = Platform.OS === 'web';

export async function getItem(key: string): Promise<string | null> {
  if (web) { try { return globalThis.localStorage?.getItem(key) ?? null; } catch { return null; } }
  return SecureStore.getItemAsync(key);
}
export async function setItem(key: string, value: string): Promise<void> {
  if (web) { try { globalThis.localStorage?.setItem(key, value); } catch { /* ignore */ } return; }
  await SecureStore.setItemAsync(key, value);
}
export async function deleteItem(key: string): Promise<void> {
  if (web) { try { globalThis.localStorage?.removeItem(key); } catch { /* ignore */ } return; }
  await SecureStore.deleteItemAsync(key);
}
