import Purchases, { PurchasesPackage } from 'react-native-purchases';
import Constants from 'expo-constants';
import { Platform } from 'react-native';
import { api, getCreds } from './api';

let configured = false;

export async function initPurchases() {
  if (configured) return;
  const extra = Constants.expoConfig?.extra ?? {};
  const apiKey = Platform.OS === 'ios' ? extra.revenueCatIosKey : extra.revenueCatAndroidKey;
  const { userId } = await getCreds();
  Purchases.configure({ apiKey, appUserID: userId }); // same id the backend uses
  configured = true;
}

export type Plans = { monthly: PurchasesPackage | null; annual: PurchasesPackage | null };

export async function getPlans(): Promise<Plans> {
  const o = (await Purchases.getOfferings()).current;
  return { monthly: o?.monthly ?? null, annual: o?.annual ?? null };
}

/** True when the store will start this plan with a free trial for this user. */
export function hasFreeTrial(p: PurchasesPackage | null): boolean {
  const prod = p?.product;
  return !!prod && (prod.introPrice?.price === 0 || !!prod.defaultOption?.freeTrialPhase);
}

/** Returns true when premium is active afterwards. */
export async function buy(pkg: PurchasesPackage): Promise<boolean> {
  await Purchases.purchasePackage(pkg);
  return (await api.syncPremium()).premium;
}

export async function restore(): Promise<boolean> {
  await Purchases.restorePurchases();
  return (await api.syncPremium()).premium;
}

/** After restoring an account on a new device, make RevenueCat use that account's id too. */
export async function switchUser(userId: string) {
  await Purchases.logIn(userId);
}
