import React, { useCallback, useState } from 'react';
import { FlatList, Pressable, RefreshControl, Text, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { api, SavedPackage } from '../../src/api';
import { useApp } from '../../src/AppContext';
import { colors, statusColor, statusLabel } from '../../src/theme';
import { fmt } from '../../src/Timeline';

export default function PackagesScreen() {
  const router = useRouter();
  const { premium, ready } = useApp();
  const [tab, setTab] = useState<'active' | 'archived'>('active');
  const [items, setItems] = useState<SavedPackage[]>([]);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    if (!premium) return;
    setRefreshing(true);
    try { setItems(await api.list(tab === 'archived')); } catch { /* ignore */ }
    setRefreshing(false);
  }, [premium, tab]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  if (ready && !premium) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center', padding: 32 }}>
        <Text style={{ fontSize: 48 }}>📦</Text>
        <Text style={{ fontSize: 22, fontWeight: '800', color: colors.text, marginTop: 8 }}>Never miss an update</Text>
        <Text style={{ color: colors.muted, textAlign: 'center', marginVertical: 12 }}>
          Premium saves your packages, keeps the full history and sends a notification whenever the status changes.
        </Text>
        <Pressable onPress={() => router.push('/paywall')} style={{ backgroundColor: colors.primary, paddingVertical: 14, paddingHorizontal: 28, borderRadius: 12 }}>
          <Text style={{ color: '#fff', fontWeight: '700' }}>Start 7-day free trial</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg, paddingTop: 56 }}>
      <View style={{ flexDirection: 'row', gap: 8, paddingHorizontal: 16, marginBottom: 8 }}>
        {(['active', 'archived'] as const).map((t) => (
          <Pressable key={t} onPress={() => setTab(t)}
            style={{ paddingVertical: 8, paddingHorizontal: 16, borderRadius: 20, backgroundColor: tab === t ? colors.primary : colors.card }}>
            <Text style={{ color: tab === t ? '#fff' : colors.text, fontWeight: '600', textTransform: 'capitalize' }}>{t}</Text>
          </Pressable>
        ))}
      </View>
      <FlatList
        data={items}
        keyExtractor={(i) => String(i.id)}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={load} />}
        contentContainerStyle={{ padding: 16, gap: 10 }}
        ListEmptyComponent={<Text style={{ color: colors.muted, textAlign: 'center', marginTop: 40 }}>
          {tab === 'active' ? 'No packages yet. Track one and tap Save.' : 'Nothing archived.'}
        </Text>}
        renderItem={({ item }) => (
          <Pressable onPress={() => router.push(`/package/${item.id}`)}
            style={{ backgroundColor: colors.card, padding: 14, borderRadius: 14, borderWidth: 1, borderColor: colors.border }}>
            <Text style={{ fontWeight: '700', color: colors.text, fontSize: 16 }}>
              {item.label || `${item.carrier.toUpperCase()} ${item.tracking_number}`}
            </Text>
            <Text style={{ color: statusColor(item.status), fontWeight: '700', marginTop: 4 }}>
              {statusLabel[item.status] ?? item.status}
            </Text>
            <Text style={{ color: colors.muted, fontSize: 12 }} numberOfLines={1}>
              {item.status_text}{item.eta ? `  ·  ETA ${fmt(item.eta)}` : ''}
            </Text>
          </Pressable>
        )}
      />
    </View>
  );
}
