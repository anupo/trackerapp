import React, { useEffect } from 'react';
import { Alert, Platform } from 'react-native';
import { useShare } from '../src/useShare';
import { findTrackingInText } from '../src/parseTracking';
import { Stack, useRouter } from 'expo-router';
import * as Notifications from 'expo-notifications';
import { AppProvider } from '../src/AppContext';
import { BiometricGate } from '../src/BiometricGate';

export default function RootLayout() {
  const router = useRouter();
  const { hasShareIntent, shareIntent, resetShareIntent } = useShare();

  // Share a tracking number (or a whole shipping email) from Messages, Mail, Safari... into ParcelPal.
  useEffect(() => {
    if (!hasShareIntent) return;
    const n = findTrackingInText(`${shareIntent.text ?? ''} ${shareIntent.webUrl ?? ''}`);
    if (n) router.push({ pathname: '/', params: { number: n } });
    else Alert.alert('No tracking number found', 'Share text that contains a FedEx, UPS or USPS tracking number.');
    resetShareIntent();
  }, [hasShareIntent, shareIntent, resetShareIntent, router]);

  // Tapping a push opens that package.
  useEffect(() => {
    if (Platform.OS === 'web') return;
    const sub = Notifications.addNotificationResponseReceivedListener((r) => {
      const data = r.notification.request.content.data;
      if (data?.packageId) router.push(`/package/${data.packageId}`);
      else if (data?.screen === 'mail') router.push('/mail');
    });
    return () => sub.remove();
  }, [router]);

  return (
    <BiometricGate>
    <AppProvider>
      <Stack>
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="package/[id]" options={{ title: 'Package' }} />
        <Stack.Screen name="scan" options={{ title: 'Scan label', presentation: 'modal' }} />
        <Stack.Screen name="mail" options={{ title: 'Informed Delivery' }} />
        <Stack.Screen name="paywall" options={{ title: 'ParcelPal Premium', presentation: 'modal' }} />
      </Stack>
    </AppProvider>
    </BiometricGate>
  );
}
