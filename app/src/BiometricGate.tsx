import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, AppState, Pressable, Text, View } from 'react-native';
import { authenticate, biometricName, isLockEnabled } from './biometric';
import { shouldLock } from './biometricLock';
import { colors } from './theme';

/**
 * Wraps the app. When the lock is on, content is hidden until Face ID succeeds:
 * on cold start and after the app has been in the background for 30+ seconds.
 * Content is not mounted while locked, so nothing renders behind the lock screen.
 */
export function BiometricGate({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [locked, setLocked] = useState(false);
  const [name, setName] = useState('Face ID');
  const [failed, setFailed] = useState(false);
  const backgroundedAt = useRef<number | null>(null);
  const prompting = useRef(false);

  const unlock = useCallback(async () => {
    if (prompting.current) return;
    prompting.current = true;
    setFailed(false);
    const ok = await authenticate('Unlock ParcelPal');
    prompting.current = false;
    if (ok) setLocked(false);
    else setFailed(true);
  }, []);

  // Cold start
  useEffect(() => {
    (async () => {
      const [enabled, label] = await Promise.all([isLockEnabled(), biometricName()]);
      setName(label);
      if (shouldLock(enabled, null, Date.now())) {
        setLocked(true);
        setReady(true);
        unlock();
      } else {
        setReady(true);
      }
    })();
  }, [unlock]);

  // Returning from background
  useEffect(() => {
    const sub = AppState.addEventListener('change', async (state) => {
      if (state === 'background') {
        backgroundedAt.current = Date.now();
      } else if (state === 'active' && backgroundedAt.current != null) {
        const enabled = await isLockEnabled();
        const was = backgroundedAt.current;
        backgroundedAt.current = null;
        if (shouldLock(enabled, was, Date.now())) {
          setLocked(true);
          unlock();
        }
      }
    });
    return () => sub.remove();
  }, [unlock]);

  if (!ready) {
    return <View style={{ flex: 1, backgroundColor: colors.bg, justifyContent: 'center' }}><ActivityIndicator /></View>;
  }

  if (locked) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center', padding: 24 }}>
        <Text style={{ fontSize: 48 }}>🔒</Text>
        <Text style={{ fontSize: 20, fontWeight: '700', color: colors.text, marginTop: 12 }}>ParcelPal is locked</Text>
        {failed && <Text style={{ color: colors.muted, marginTop: 8 }}>Authentication failed. Try again.</Text>}
        <Pressable onPress={unlock} style={{ backgroundColor: colors.primary, paddingVertical: 14, paddingHorizontal: 24, borderRadius: 12, marginTop: 20 }}>
          <Text style={{ color: '#fff', fontWeight: '700' }}>Unlock with {name}</Text>
        </Pressable>
      </View>
    );
  }

  return <>{children}</>;
}
