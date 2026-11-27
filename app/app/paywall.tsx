import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import type { PurchasesPackage } from 'react-native-purchases';
import { buy, getPlans, hasFreeTrial, Plans, restore } from '../src/purchases';
import { useApp } from '../src/AppContext';
import { colors } from '../src/theme';

const PERKS = [
  '🔔 Push notification on every status change',
  '🗂️ Saved packages with full history',
  '📷 Scan shipping labels',
  '⏰ Morning summary and stuck-package alerts',
  '🏷️ Labels, archive and CSV export'
];

export default function Paywall() {
  const router = useRouter();
  const { setPremium } = useApp();
  const [plans, setPlans] = useState<Plans>({ monthly: null, annual: null });
  const [choice, setChoice] = useState<'annual' | 'monthly'>('annual');
  const [busy, setBusy] = useState(false);

  useEffect(() => { getPlans().then(setPlans).catch(() => {}); }, []);

  const selected: PurchasesPackage | null = plans[choice] ?? plans.monthly ?? plans.annual;
  const trial = hasFreeTrial(selected);

  // "Save 44%" computed from the real store prices.
  const savings =
    plans.monthly && plans.annual
      ? Math.round((1 - plans.annual.product.price / (plans.monthly.product.price * 12)) * 100)
      : null;

  const run = async (fn: () => Promise<boolean>) => {
    setBusy(true);
    try {
      if (await fn()) { setPremium(true); router.back(); }
      else Alert.alert('No active subscription found');
    } catch (e: any) {
      if (!e?.userCancelled) Alert.alert('Purchase failed', e?.message ?? '');
    }
    setBusy(false);
  };

  const Plan = ({ id, title, sub, badge }: { id: 'annual' | 'monthly'; title: string; sub: string; badge?: string }) => {
    const p = plans[id];
    const on = choice === id;
    if (!p) return null;
    return (
      <Pressable onPress={() => setChoice(id)}
        style={{ backgroundColor: colors.card, padding: 14, borderRadius: 14, marginBottom: 10, borderWidth: 2, borderColor: on ? colors.primary : colors.border }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <Text style={{ fontWeight: '800', color: colors.text, fontSize: 16 }}>{title}</Text>
          {badge && <Text style={{ color: colors.ok, fontWeight: '800' }}>{badge}</Text>}
        </View>
        <Text style={{ color: colors.muted }}>{p.product.priceString} {sub}</Text>
      </Pressable>
    );
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg, padding: 24, justifyContent: 'center' }}>
      <Text style={{ fontSize: 30, fontWeight: '800', color: colors.text }}>ParcelPal Premium</Text>
      <Text style={{ color: colors.muted, marginBottom: 20 }}>Tracking stays free. Premium does the watching for you.</Text>
      {PERKS.map((p) => <Text key={p} style={{ fontSize: 16, color: colors.text, marginBottom: 8 }}>{p}</Text>)}

      <View style={{ marginTop: 16 }}>
        <Plan id="annual" title="Annual" sub="per year" badge={savings ? `Save ${savings}%` : undefined} />
        <Plan id="monthly" title="Monthly" sub="per month" />
      </View>

      <Pressable disabled={busy || !selected} onPress={() => run(() => buy(selected!))}
        style={{ backgroundColor: colors.primary, padding: 16, borderRadius: 14, alignItems: 'center', opacity: selected ? 1 : 0.5 }}>
        {busy ? <ActivityIndicator color="#fff" /> :
          <Text style={{ color: '#fff', fontWeight: '800', fontSize: 17 }}>
            {trial ? 'Start 7-day free trial' : 'Subscribe'}
          </Text>}
      </Pressable>
      {selected && (
        <Text style={{ color: colors.muted, fontSize: 12, textAlign: 'center', marginTop: 8 }}>
          {trial ? `Free for 7 days, then ${selected.product.priceString}` : selected.product.priceString}
          {choice === 'annual' ? '/year' : '/month'}. Cancel anytime.
        </Text>
      )}
      <Pressable onPress={() => run(restore)} style={{ padding: 14, alignItems: 'center' }}>
        <Text style={{ color: colors.primary, fontWeight: '600' }}>Restore purchases</Text>
      </Pressable>
      <Text style={{ color: colors.muted, fontSize: 11, textAlign: 'center' }}>
        Renews automatically until cancelled in your App Store / Google Play account settings.
      </Text>
    </View>
  );
}
