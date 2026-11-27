import React from 'react';
import { Text, View } from 'react-native';
import { TrackEvent } from './api';
import { colors } from './theme';

export const fmt = (ts?: string | null) => {
  if (!ts) return '';
  const d = new Date(ts);
  return isNaN(d.getTime()) ? ts : d.toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
};

export function Timeline({ events }: { events: TrackEvent[] }) {
  if (!events.length) return <Text style={{ color: colors.muted }}>No scan events yet.</Text>;
  return (
    <View>
      {events.map((e, i) => (
        <View key={`${e.ts}-${i}`} style={{ flexDirection: 'row', marginBottom: 14 }}>
          <View style={{ alignItems: 'center', marginRight: 12 }}>
            <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: i === 0 ? colors.primary : colors.border }} />
            {i < events.length - 1 && <View style={{ width: 2, flex: 1, backgroundColor: colors.border, marginTop: 2 }} />}
          </View>
          <View style={{ flex: 1 }}>
            <Text style={{ color: colors.text, fontWeight: i === 0 ? '700' : '500' }}>{e.description}</Text>
            <Text style={{ color: colors.muted, fontSize: 12 }}>
              {fmt(e.ts)}{e.location ? `  ·  ${e.location}` : ''}
            </Text>
          </View>
        </View>
      ))}
    </View>
  );
}
