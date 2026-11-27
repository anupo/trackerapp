import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { Alert } from 'react-native';
import Constants from 'expo-constants';
import { api } from './api';
import { isOutdated } from './version';
import { initPurchases } from './purchases';
import { registerForPush } from './notifications';
import { syncWidgetCreds } from './widgetSync';

type Ctx = { ready: boolean; premium: boolean; setPremium: (v: boolean) => void; reload: () => Promise<void> };
const AppCtx = createContext<Ctx>({ ready: false, premium: false, setPremium: () => {}, reload: async () => {} });
export const useApp = () => useContext(AppCtx);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [premium, setPremiumState] = useState(false);

  const setPremium = useCallback((v: boolean) => {
    setPremiumState(v);
    if (v) {
      registerForPush().catch(() => {});
      syncWidgetCreds();
      // Lets the server send the morning summary at 8am local time.
      api.setSettings({ timezone: Intl.DateTimeFormat().resolvedOptions().timeZone }).catch(() => {});
    }
  }, []);

  const reload = useCallback(async () => {
    try {
      const v = await api.version().catch(() => null);
      const installed = Constants.expoConfig?.version ?? '0.0.0';
      if (v && isOutdated(installed, v.minAppVersion)) {
        Alert.alert('Update required', `Please update ParcelPal to continue (you have ${installed}, minimum is ${v.minAppVersion}).`);
      }
      await initPurchases();
      let p = (await api.me()).premium;
      if (!p) p = (await api.syncPremium().catch(() => ({ premium: false }))).premium;
      setPremium(p);
    } catch {
      /* offline: stay on free tier until next launch */
    } finally {
      setReady(true);
    }
  }, [setPremium]);

  useEffect(() => { reload(); }, [reload]);

  return <AppCtx.Provider value={{ ready, premium, setPremium, reload }}>{children}</AppCtx.Provider>;
}
