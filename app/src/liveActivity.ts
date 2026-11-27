import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo-modules-core';
import { api, SavedPackage } from './api';

// Provided by modules/parcel-live-activity (iOS 16.2+, needs a dev build; absent in Expo Go).
const Native = requireOptionalNativeModule<{
  start(name: string, status: string, statusText: string): Promise<string | null>;
}>('ParcelLiveActivity');

export const liveActivitiesAvailable = Platform.OS === 'ios' && !!Native;

/** Shows the package on the Lock Screen / Dynamic Island and lets the server update it by push. */
export async function startLiveActivity(pkg: SavedPackage): Promise<boolean> {
  if (!Native) return false;
  const name = pkg.label || `${pkg.carrier.toUpperCase()} ${pkg.tracking_number}`;
  const pushToken = await Native.start(name, pkg.status, pkg.status_text ?? '');
  if (!pushToken) return false;
  await api.registerLiveActivity(pkg.id, pushToken);
  return true;
}
