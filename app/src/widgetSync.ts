import { Platform } from 'react-native';
import SharedGroupPreferences from 'react-native-shared-group-preferences';
import { API_BASE, getCreds } from './api';

export const APP_GROUP = 'group.com.example.parcelpal';

/**
 * Gives the iOS home-screen widget what it needs to call the API (it runs in a separate process).
 * Stored in the App Group container shared by the app and the widget extension.
 */
export async function syncWidgetCreds() {
  if (Platform.OS !== 'ios') return;
  try {
    const c = await getCreds();
    await SharedGroupPreferences.setItem('parcelpal', JSON.stringify({ apiUrl: API_BASE, userId: c.userId, token: c.token }), APP_GROUP);
  } catch { /* widget just stays empty */ }
}
