import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { api, ApiError, TrackResult } from '../../src/api';
import { useApp } from '../../src/AppContext';
import { Timeline, fmt } from '../../src/Timeline';
import { colors, statusColor, statusLabel } from '../../src/theme';

const CARRIERS = [
  { id: undefined, name: 'Auto' },
  { id: 'fedex', name: 'FedEx' },
  { id: 'ups', name: 'UPS' },
  { id: 'usps', name: 'USPS' }
] as const;

export default function TrackScreen() {
  const router = useRouter();
  const { premium } = useApp();
  const [number, setNumber] = useState('');
  const [carrier, setCarrier] = useState<string | undefined>(undefined);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<TrackResult | null>(null);

  // Arriving from the barcode scanner with ?number=...
  const params = useLocalSearchParams<{ number?: string }>();
  useEffect(() => {
    if (params.number) { setNumber(params.number); setCarrier(undefined); lookup(params.number); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.number]);

  const scan = () => (premium ? router.push('/scan') : router.push('/paywall'));

  const lookup = async (override?: string) => {
    setLoading(true); setError(null); setResult(null);
    try {
      setResult(await api.track((override ?? number).trim(), override ? undefined : carrier));
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Something went wrong');
    } finally {
      setLoading(false);
    }
  };

  const save = async () => {
    if (!premium) return router.push('/paywall');
    try {
      const p = await api.add(result!.trackingNumber, result!.carrier);
      router.push(`/package/${p.id}`);
    } catch (e) {
      Alert.alert('Could not save', e instanceof Error ? e.message : '');
    }
  };

  return (
    <ScrollView style={{ flex: 1, backgroundColor: colors.bg }} contentContainerStyle={{ padding: 16, paddingTop: 64 }}
      keyboardShouldPersistTaps="handled">
      <Text style={{ fontSize: 28, fontWeight: '800', color: colors.text, marginBottom: 4 }}>Track a package</Text>
      <Text style={{ color: colors.muted, marginBottom: 16 }}>FedEx, UPS and USPS. Free, always.</Text>

      <TextInput
        value={number} onChangeText={setNumber} placeholder="Tracking number" autoCapitalize="characters"
        autoCorrect={false} onSubmitEditing={() => lookup()} returnKeyType="search"
        style={{ backgroundColor: colors.card, borderRadius: 12, padding: 14, fontSize: 16, borderWidth: 1, borderColor: colors.border }}
      />
      <View style={{ flexDirection: 'row', gap: 8, marginVertical: 12 }}>
        {CARRIERS.map((c) => {
          const on = carrier === c.id;
          return (
            <Pressable key={c.name} onPress={() => setCarrier(c.id)}
              style={{ paddingVertical: 8, paddingHorizontal: 14, borderRadius: 20, backgroundColor: on ? colors.primary : colors.card, borderWidth: 1, borderColor: on ? colors.primary : colors.border }}>
              <Text style={{ color: on ? '#fff' : colors.text, fontWeight: '600' }}>{c.name}</Text>
            </Pressable>
          );
        })}
      </View>
      <Pressable onPress={scan} style={{ alignSelf: 'flex-start', marginBottom: 12 }}>
        <Text style={{ color: colors.primary, fontWeight: '700' }}>{premium ? '📷 Scan a label' : '🔒 📷 Scan a label (Premium)'}</Text>
      </Pressable>
      <Pressable onPress={() => lookup()} disabled={loading || number.trim().length < 8}
        style={{ backgroundColor: colors.primary, padding: 14, borderRadius: 12, alignItems: 'center', opacity: number.trim().length < 8 ? 0.5 : 1 }}>
        {loading ? <ActivityIndicator color="#fff" /> : <Text style={{ color: '#fff', fontWeight: '700', fontSize: 16 }}>Track</Text>}
      </Pressable>

      {error && <Text style={{ color: colors.bad, marginTop: 16 }}>{error}</Text>}

      {result && (
        <View style={{ backgroundColor: colors.card, borderRadius: 16, padding: 16, marginTop: 20, borderWidth: 1, borderColor: colors.border }}>
          <Text style={{ color: colors.muted, fontSize: 12 }}>{result.carrier.toUpperCase()} · {result.trackingNumber}</Text>
          <Text style={{ fontSize: 22, fontWeight: '800', color: statusColor(result.status), marginTop: 4 }}>
            {statusLabel[result.status] ?? result.statusText}
          </Text>
          <Text style={{ color: colors.text, marginBottom: 4 }}>{result.statusText}</Text>
          {result.eta && <Text style={{ color: colors.muted, marginBottom: 12 }}>Estimated delivery: {fmt(result.eta)}</Text>}
          <Timeline events={result.events} />
          <Pressable onPress={save}
            style={{ marginTop: 8, borderWidth: 1.5, borderColor: colors.primary, padding: 12, borderRadius: 12, alignItems: 'center' }}>
            <Text style={{ color: colors.primary, fontWeight: '700' }}>
              {premium ? 'Save & get notifications' : '🔒 Save & get notifications (Premium)'}
            </Text>
          </Pressable>
        </View>
      )}
    </ScrollView>
  );
}
