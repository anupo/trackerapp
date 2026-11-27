import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Pressable, RefreshControl, ScrollView, Text, TextInput, View } from 'react-native';
import { useLocalSearchParams, useNavigation, useRouter } from 'expo-router';
import { api, SavedPackage } from '../../src/api';
import { NOTIFY_LABELS, NotifyMode } from '../../src/format';
import { liveActivitiesAvailable, startLiveActivity } from '../../src/liveActivity';
import { Timeline, fmt } from '../../src/Timeline';
import { colors, statusColor, statusLabel } from '../../src/theme';

export default function PackageDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const pid = Number(id);
  const router = useRouter();
  const nav = useNavigation();
  const [pkg, setPkg] = useState<SavedPackage | null>(null);
  const [busy, setBusy] = useState(false);
  const [label, setLabel] = useState('');

  const load = useCallback(async () => {
    const p = await api.get(pid);
    setPkg(p);
    setLabel(p.label ?? '');
    nav.setOptions({ title: p.label || `${p.carrier.toUpperCase()} ${p.tracking_number}` });
  }, [pid, nav]);

  useEffect(() => { load().catch(() => {}); }, [load]);

  const refresh = async () => {
    setBusy(true);
    try { await api.refresh(pid); await load(); } catch (e) { Alert.alert('Refresh failed', (e as Error).message); }
    setBusy(false);
  };

  const setNotify = async (mode: NotifyMode) => {
    await api.update(pid, { notify: mode });
    setPkg((p) => (p ? { ...p, notify: mode } : p));
  };

  const lockScreen = async () => {
    try {
      const ok = await startLiveActivity(pkg!);
      Alert.alert(ok ? 'On your Lock Screen' : 'Not available', ok ? 'Updates appear automatically until delivery.' : 'Live Activities are turned off or not supported on this device.');
    } catch (e) { Alert.alert('Could not start', (e as Error).message); }
  };

  const saveLabel = async () => { await api.update(pid, { label: label.trim() || null }); load(); };
  const toggleArchive = async () => { await api.update(pid, { archived: !pkg!.archived }); router.back(); };
  const remove = () =>
    Alert.alert('Delete package?', 'Its saved history will be deleted too.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: async () => { await api.remove(pid); router.back(); } }
    ]);

  if (!pkg) return null;
  return (
    <ScrollView style={{ flex: 1, backgroundColor: colors.bg }} contentContainerStyle={{ padding: 16 }}
      refreshControl={<RefreshControl refreshing={busy} onRefresh={refresh} />}>
      <Text style={{ color: colors.muted, fontSize: 12 }}>{pkg.carrier.toUpperCase()} · {pkg.tracking_number}</Text>
      <Text style={{ fontSize: 26, fontWeight: '800', color: statusColor(pkg.status), marginVertical: 4 }}>
        {statusLabel[pkg.status] ?? pkg.status}
      </Text>
      <Text style={{ color: colors.text }}>{pkg.status_text}</Text>
      {pkg.eta && <Text style={{ color: colors.muted, marginTop: 4 }}>Estimated delivery: {fmt(pkg.eta)}</Text>}

      <View style={{ flexDirection: 'row', gap: 8, marginVertical: 16 }}>
        <TextInput value={label} onChangeText={setLabel} placeholder="Add a label (e.g. Mom's gift)"
          style={{ flex: 1, backgroundColor: colors.card, borderRadius: 10, padding: 10, borderWidth: 1, borderColor: colors.border }} />
        <Pressable onPress={saveLabel} style={{ backgroundColor: colors.primary, borderRadius: 10, justifyContent: 'center', paddingHorizontal: 16 }}>
          <Text style={{ color: '#fff', fontWeight: '700' }}>Save</Text>
        </Pressable>
      </View>

      <Text style={{ fontWeight: '700', color: colors.text, marginBottom: 6 }}>Notifications for this package</Text>
      <View style={{ flexDirection: 'row', gap: 8, marginBottom: 16 }}>
        {(Object.keys(NOTIFY_LABELS) as NotifyMode[]).map((m) => {
          const on = (pkg.notify ?? 'all') === m;
          return (
            <Pressable key={m} onPress={() => setNotify(m)}
              style={{ flex: 1, paddingVertical: 10, borderRadius: 10, alignItems: 'center', backgroundColor: on ? colors.primary : colors.card, borderWidth: 1, borderColor: on ? colors.primary : colors.border }}>
              <Text style={{ color: on ? '#fff' : colors.text, fontWeight: '600', fontSize: 12 }}>{NOTIFY_LABELS[m]}</Text>
            </Pressable>
          );
        })}
      </View>
      {liveActivitiesAvailable && pkg.status !== 'delivered' && (
        <Pressable onPress={lockScreen} style={{ padding: 12, borderRadius: 12, alignItems: 'center', backgroundColor: colors.card, borderWidth: 1, borderColor: colors.primary, marginBottom: 16 }}>
          <Text style={{ fontWeight: '700', color: colors.primary }}>📍 Track on Lock Screen</Text>
        </Pressable>
      )}

      <View style={{ backgroundColor: colors.card, borderRadius: 16, padding: 16, borderWidth: 1, borderColor: colors.border }}>
        <Text style={{ fontWeight: '800', marginBottom: 12, color: colors.text }}>History</Text>
        <Timeline events={pkg.events ?? []} />
      </View>

      <View style={{ flexDirection: 'row', gap: 10, marginTop: 16 }}>
        <Pressable onPress={toggleArchive} style={{ flex: 1, padding: 12, borderRadius: 12, alignItems: 'center', backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border }}>
          <Text style={{ fontWeight: '600', color: colors.text }}>{pkg.archived ? 'Unarchive' : 'Archive'}</Text>
        </Pressable>
        <Pressable onPress={remove} style={{ flex: 1, padding: 12, borderRadius: 12, alignItems: 'center', backgroundColor: colors.card, borderWidth: 1, borderColor: colors.bad }}>
          <Text style={{ fontWeight: '600', color: colors.bad }}>Delete</Text>
        </Pressable>
      </View>
    </ScrollView>
  );
}
