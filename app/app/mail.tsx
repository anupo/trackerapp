import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Image, Linking, Pressable, ScrollView, Text, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { useFocusEffect } from 'expo-router';
import { api, Inbox, MailPiece } from '../src/api';
import { colors } from '../src/theme';

function MailImage({ id }: { id: number }) {
  const [src, setSrc] = useState<{ uri: string; headers: Record<string, string> } | null>(null);
  useEffect(() => { api.imageSource(id).then(setSrc); }, [id]);
  if (!src) return <View style={{ width: 150, height: 90, backgroundColor: colors.border, borderRadius: 8 }} />;
  return <Image source={src} style={{ width: 150, height: 90, borderRadius: 8, backgroundColor: colors.border }} resizeMode="cover" />;
}

export default function MailScreen() {
  const [inbox, setInbox] = useState<Inbox | null>(null);
  const [pieces, setPieces] = useState<MailPiece[]>([]);

  const load = useCallback(async () => {
    try {
      setInbox(await api.inbox());
      setPieces(await api.mail());
    } catch { /* ignore */ }
  }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  const days = [...new Set(pieces.map((p) => p.day))];

  const clear = () =>
    Alert.alert('Delete all mail previews?', 'Images are also deleted automatically after 30 days.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: async () => { await api.deleteMail(); load(); } }
    ]);

  return (
    <ScrollView style={{ flex: 1, backgroundColor: colors.bg }} contentContainerStyle={{ padding: 16 }}>
      <View style={{ backgroundColor: colors.card, padding: 16, borderRadius: 16, borderWidth: 1, borderColor: colors.border }}>
        <Text style={{ fontWeight: '800', fontSize: 18, color: colors.text }}>USPS Informed Delivery</Text>
        <Text style={{ color: colors.muted, marginVertical: 8 }}>
          1. Sign up (free) at informeddelivery.usps.com.{'\n'}
          2. In your email app, forward the USPS Daily Digest to the address below. Set up an automatic forwarding rule for emails from USPS Informed Delivery.{'\n'}
          3. Mail previews and packages show up here and in My packages every morning.{'\n\n'}
          Tip: forward shipping emails from Amazon, Walmart, Etsy and others to the same address and their tracking numbers are added automatically.
        </Text>
        {inbox && (
          <Pressable onPress={async () => { await Clipboard.setStringAsync(inbox.address); Alert.alert('Copied'); }}
            style={{ backgroundColor: colors.bg, padding: 12, borderRadius: 10, borderWidth: 1, borderColor: colors.border }}>
            <Text selectable style={{ color: colors.text, fontWeight: '700' }}>{inbox.address}</Text>
            <Text style={{ color: colors.primary, fontSize: 12, marginTop: 2 }}>Tap to copy</Text>
          </Pressable>
        )}
        {inbox?.verification && (
          <View style={{ marginTop: 12, padding: 12, borderRadius: 10, backgroundColor: '#fef3c7' }}>
            <Text style={{ fontWeight: '700' }}>Gmail forwarding confirmation</Text>
            {inbox.verification.code && <Text selectable>Code: {inbox.verification.code}</Text>}
            {inbox.verification.link && (
              <Pressable onPress={() => Linking.openURL(inbox.verification!.link!)}>
                <Text style={{ color: colors.primary, fontWeight: '700' }}>Open confirmation link</Text>
              </Pressable>
            )}
          </View>
        )}
        <Text style={{ color: colors.muted, fontSize: 11, marginTop: 10 }}>
          Only the Daily Digest is read. Mail images are private to you and deleted after 30 days.
        </Text>
      </View>

      {days.length === 0 && (
        <Text style={{ color: colors.muted, textAlign: 'center', marginTop: 32 }}>
          No mail previews yet. They appear after your first forwarded digest.
        </Text>
      )}
      {days.map((d) => (
        <View key={d} style={{ marginTop: 20 }}>
          <Text style={{ fontWeight: '800', color: colors.text, marginBottom: 8 }}>{d}</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
            {pieces.filter((p) => p.day === d).map((p) => (
              <View key={p.id}>
                <MailImage id={p.id} />
                {p.sender && <Text style={{ color: colors.muted, fontSize: 11, width: 150 }} numberOfLines={1}>{p.sender}</Text>}
              </View>
            ))}
          </View>
        </View>
      ))}
      {pieces.length > 0 && (
        <Pressable onPress={clear} style={{ marginTop: 28, alignItems: 'center' }}>
          <Text style={{ color: colors.bad, fontWeight: '600' }}>Delete all mail previews</Text>
        </Pressable>
      )}
    </ScrollView>
  );
}
