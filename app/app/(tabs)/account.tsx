import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Linking, Platform, Pressable, ScrollView, Switch, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import Constants from 'expo-constants';
import { api, Provider } from '../../src/api';
import { useApp } from '../../src/AppContext';
import { registerForPush } from '../../src/notifications';
import { SignInButtons } from '../../src/SignIn';
import { deleteMyAccount, signOutThisDevice } from '../../src/auth';
import { describeQuietHours, formatHour, stepHour } from '../../src/format';
import { authenticate, biometricName, biometricsAvailable, isLockEnabled, setLockEnabled } from '../../src/biometric';
import { colors } from '../../src/theme';

const Card = ({ children }: { children: React.ReactNode }) => (
  <View style={{ backgroundColor: colors.card, padding: 16, borderRadius: 12, marginBottom: 10, borderWidth: 1, borderColor: colors.border }}>
    {children}
  </View>
);

const SectionTitle = ({ children }: { children: string }) => (
  <Text style={{ color: colors.muted, fontWeight: '700', fontSize: 12, marginTop: 14, marginBottom: 8, textTransform: 'uppercase' }}>{children}</Text>
);

export default function Account() {
  const router = useRouter();
  const { premium, reload } = useApp();
  const [digest, setDigest] = useState(true);
  const [stuck, setStuck] = useState(true);
  const [quiet, setQuiet] = useState<{ start: number; end: number } | null>(null);
  const [providers, setProviders] = useState<Provider[]>([]);
  const [lockOn, setLockOn] = useState(false);
  const [lockAvailable, setLockAvailable] = useState(false);
  const [lockName, setLockName] = useState('Face ID');

  useEffect(() => {
    (async () => {
      setLockOn(await isLockEnabled());
      setLockAvailable(await biometricsAvailable());
      setLockName(await biometricName());
    })();
  }, []);

  // Require a successful scan before changing the setting, so nobody else can turn it off.
  const toggleLock = async (v: boolean) => {
    if (v && !(await biometricsAvailable())) {
      Alert.alert(`${lockName} not set up`, `Set up ${lockName} or a passcode in your phone's Settings first.`);
      return;
    }
    if (!(await authenticate(v ? `Turn on ${lockName} lock` : `Turn off ${lockName} lock`))) return;
    await setLockEnabled(v);
    setLockOn(v);
  };

  const load = useCallback(async () => {
    try {
      const m = await api.me();
      setProviders(m.signedInWith);
      setDigest(m.settings.digestEnabled);
      setStuck(m.settings.stuckEnabled);
      setQuiet(m.settings.quietStart != null && m.settings.quietEnd != null
        ? { start: m.settings.quietStart, end: m.settings.quietEnd } : null);
    } catch { /* offline */ }
  }, []);
  useEffect(() => { load(); }, [load, premium]);

  const Row = ({ title, onPress, danger }: { title: string; onPress: () => void; danger?: boolean }) => (
    <Pressable onPress={onPress} style={{ backgroundColor: colors.card, padding: 16, borderRadius: 12, marginBottom: 10, borderWidth: 1, borderColor: danger ? colors.bad : colors.border }}>
      <Text style={{ fontWeight: '600', color: danger ? colors.bad : colors.text }}>{title}</Text>
    </Pressable>
  );

  const Toggle = ({ title, sub, value, onChange }: { title: string; sub: string; value: boolean; onChange: (v: boolean) => void }) => (
    <View style={{ backgroundColor: colors.card, padding: 16, borderRadius: 12, marginBottom: 10, borderWidth: 1, borderColor: colors.border, flexDirection: 'row', alignItems: 'center' }}>
      <View style={{ flex: 1, paddingRight: 12 }}>
        <Text style={{ fontWeight: '600', color: colors.text }}>{title}</Text>
        <Text style={{ color: colors.muted, fontSize: 12 }}>{sub}</Text>
      </View>
      <Switch value={value} onValueChange={onChange} />
    </View>
  );

  const Stepper = ({ label, hour, onChange }: { label: string; hour: number; onChange: (h: number) => void }) => (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 10 }}>
      <Text style={{ color: colors.text }}>{label}</Text>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
        <Pressable onPress={() => onChange(stepHour(hour, -1))}><Text style={{ fontSize: 22, color: colors.primary }}>−</Text></Pressable>
        <Text style={{ minWidth: 56, textAlign: 'center', fontWeight: '700', color: colors.text }}>{formatHour(hour)}</Text>
        <Pressable onPress={() => onChange(stepHour(hour, 1))}><Text style={{ fontSize: 22, color: colors.primary }}>+</Text></Pressable>
      </View>
    </View>
  );

  const setQuietHours = (q: { start: number; end: number } | null) => {
    setQuiet(q);
    api.setSettings({ quietStart: q ? q.start : null, quietEnd: q ? q.end : null });
  };

  const signOut = () =>
    Alert.alert('Sign out of this device?', 'Your account stays safe. Sign in again to get it back.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Sign out', onPress: async () => { await signOutThisDevice(); await reload(); load(); } }
    ]);

  const remove = () =>
    Alert.alert('Delete account?',
      'This permanently deletes your packages, history and mail previews. Cancel your subscription separately in your App Store / Google Play settings.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Delete everything', style: 'destructive', onPress: async () => { await deleteMyAccount(); await reload(); load(); } }
      ]);

  return (
    <ScrollView style={{ flex: 1, backgroundColor: colors.bg }} contentContainerStyle={{ padding: 16, paddingTop: 64, paddingBottom: 40 }}>
      <Text style={{ fontSize: 28, fontWeight: '800', color: colors.text, marginBottom: 16 }}>Account</Text>

      <View style={{ backgroundColor: premium ? colors.primary : colors.card, padding: 18, borderRadius: 16, marginBottom: 10, borderWidth: 1, borderColor: colors.border }}>
        <Text style={{ fontSize: 18, fontWeight: '800', color: premium ? '#fff' : colors.text }}>
          {premium ? 'Premium active ✓' : 'Free plan'}
        </Text>
        <Text style={{ color: premium ? '#dbeafe' : colors.muted, marginTop: 4 }}>
          {premium ? 'Notifications, history and extras are on.' : 'Live tracking only. Upgrade for notifications and history.'}
        </Text>
      </View>
      {!premium && <Row title="Try Premium free for 7 days" onPress={() => router.push('/paywall')} />}

      <SectionTitle>Backup and devices</SectionTitle>
      {providers.length > 0 ? (
        <Card>
          <Text style={{ fontWeight: '700', color: colors.text }}>Backed up with {providers.map((p) => (p === 'apple' ? 'Apple' : 'Google')).join(' + ')} ✓</Text>
          <Text style={{ color: colors.muted, fontSize: 12, marginTop: 2 }}>Sign in on a new phone to restore your packages and subscription.</Text>
        </Card>
      ) : (
        <Card>
          <Text style={{ fontWeight: '700', color: colors.text, marginBottom: 4 }}>Back up your account</Text>
          <Text style={{ color: colors.muted, fontSize: 12, marginBottom: 12 }}>
            Without it, a new phone or reinstall starts empty. Sign in to restore your packages, history and subscription anywhere.
          </Text>
          <SignInButtons onDone={async () => { await reload(); load(); }} />
        </Card>
      )}

      <SectionTitle>Security</SectionTitle>
      <Toggle title={`Lock with ${lockName}`} sub={lockAvailable ? 'Ask for it when you open the app or return after 30 seconds away' : `${lockName} or a passcode must be set up on your phone`}
        value={lockOn} onChange={toggleLock} />

      {premium && (
        <>
          <SectionTitle>Notifications</SectionTitle>
          <Toggle title="Morning summary" sub="8am: packages arriving today"
            value={digest} onChange={(v) => { setDigest(v); api.setSettings({ digestEnabled: v }); }} />
          <Toggle title="Stuck package alerts" sub="Notify if there's no new scan for 2 days"
            value={stuck} onChange={(v) => { setStuck(v); api.setSettings({ stuckEnabled: v }); }} />
          <Card>
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <View style={{ flex: 1, paddingRight: 12 }}>
                <Text style={{ fontWeight: '600', color: colors.text }}>Quiet hours</Text>
                <Text style={{ color: colors.muted, fontSize: 12 }}>
                  {describeQuietHours(quiet?.start ?? null, quiet?.end ?? null)
                    ? `No notifications ${describeQuietHours(quiet!.start, quiet!.end)}. They arrive when quiet hours end.`
                    : 'Hold notifications overnight.'}
                </Text>
              </View>
              <Switch value={!!quiet} onValueChange={(v) => setQuietHours(v ? { start: 22, end: 7 } : null)} />
            </View>
            {quiet && (
              <>
                <Stepper label="From" hour={quiet.start} onChange={(h) => setQuietHours({ ...quiet, start: h })} />
                <Stepper label="Until" hour={quiet.end} onChange={(h) => setQuietHours({ ...quiet, end: h })} />
              </>
            )}
          </Card>
          <Text style={{ color: colors.muted, fontSize: 12, marginBottom: 10 }}>
            Open a package to choose "All updates", "Important only" or "Muted" for just that package.
          </Text>
          <Row title="Re-enable notifications" onPress={async () => {
            const ok = await registerForPush();
            Alert.alert(ok ? 'Notifications are on' : 'Notifications are off',
              ok ? '' : 'Allow notifications for ParcelPal in system settings.');
          }} />
        </>
      )}

      <SectionTitle>Add packages automatically</SectionTitle>
      <Row title={premium ? '📬 USPS Informed Delivery and order emails' : '🔒 📬 Informed Delivery and order emails (Premium)'}
        onPress={() => router.push(premium ? '/mail' : '/paywall')} />

      <SectionTitle>Subscription and data</SectionTitle>
      <Row title="Manage subscription" onPress={() =>
        Linking.openURL(Platform.OS === 'ios' ? 'https://apps.apple.com/account/subscriptions' : 'https://play.google.com/store/account/subscriptions')} />
      {providers.length > 0 && <Row title="Sign out of this device" onPress={signOut} />}
      <Row title="Delete account and data" danger onPress={remove} />

      <Text style={{ color: colors.muted, textAlign: 'center', marginTop: 12, fontSize: 12 }}>
        ParcelPal v{Constants.expoConfig?.version}
      </Text>
    </ScrollView>
  );
}
