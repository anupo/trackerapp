import * as SecureStore from 'expo-secure-store';
import Constants from 'expo-constants';

const BASE: string = Constants.expoConfig?.extra?.apiUrl;
export const API_BASE = BASE;

export type TrackEvent = { ts: string; description: string; location?: string };
export type TrackResult = {
  carrier: 'fedex' | 'ups' | 'usps';
  trackingNumber: string;
  status: string;
  statusText: string;
  eta: string | null;
  events: TrackEvent[];
};
export type SavedPackage = {
  id: number;
  tracking_number: string;
  carrier: string;
  label: string | null;
  status: string;
  status_text: string | null;
  eta: string | null;
  archived: number;
  notify: 'all' | 'important' | 'off';
  events?: TrackEvent[];
};

export type MailPiece = { id: number; day: string; sender: string | null };
export type Inbox = { address: string; verification: { code: string | null; link: string | null } | null };
export type Settings = {
  timezone: string; digestEnabled: boolean; stuckEnabled: boolean;
  quietStart: number | null; quietEnd: number | null;
};
export type Provider = 'apple' | 'google';

export class ApiError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

type Creds = { userId: string; token: string };
let creds: Creds | null = null;

export async function setCreds(c: Creds) {
  await SecureStore.setItemAsync('userId', c.userId);
  await SecureStore.setItemAsync('token', c.token);
  creds = c;
}

/** Forgets this device's account. The next call registers a fresh anonymous one. */
export async function clearCreds() {
  await SecureStore.deleteItemAsync('userId');
  await SecureStore.deleteItemAsync('token');
  creds = null;
}

export async function getCreds(): Promise<Creds> {
  if (creds) return creds;
  const userId = await SecureStore.getItemAsync('userId');
  const token = await SecureStore.getItemAsync('token');
  if (userId && token) return (creds = { userId, token });
  const res = await fetch(`${BASE}/api/register`, { method: 'POST' });
  if (!res.ok) throw new ApiError(res.status, 'Could not reach server');
  const fresh = (await res.json()) as Creds;
  await SecureStore.setItemAsync('userId', fresh.userId);
  await SecureStore.setItemAsync('token', fresh.token);
  return (creds = fresh);
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const c = await getCreds();
  const res = await fetch(`${BASE}/api${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      'x-user-id': c.userId,
      Authorization: `Bearer ${c.token}`,
      ...(init.headers || {})
    }
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, body.error || `Error ${res.status}`);
  return body as T;
}

export const api = {
  me: () => request<{ userId: string; premium: boolean; settings: Settings; signedInWith: Provider[] }>('/me'),
  linkIdentity: (provider: Provider, idToken: string) =>
    request<{ status: 'linked' | 'already' }>('/auth/identity', { method: 'POST', body: JSON.stringify({ provider, idToken }) }),
  /** Restores an existing account on this device (no credentials needed, the ID token proves who you are). */
  signIn: async (provider: Provider, idToken: string): Promise<Creds> => {
    const res = await fetch(`${BASE}/api/auth/signin`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ provider, idToken })
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new ApiError(res.status, body.error || 'Sign-in failed');
    return body as Creds;
  },
  signOut: () => request('/auth/signout', { method: 'POST' }),
  deleteAccount: () => request('/account', { method: 'DELETE' }),
  version: async () => (await fetch(`${BASE}/api/version`)).json() as Promise<{ version: string; minAppVersion: string }>,
  inbox: () => request<Inbox>('/inbox'),
  mail: () => request<MailPiece[]>('/mail'),
  deleteMail: () => request('/mail', { method: 'DELETE' }),
  imageSource: async (id: number) => {
    const c = await getCreds();
    return { uri: `${BASE}/api/mail/${id}/image`, headers: { 'x-user-id': c.userId, Authorization: `Bearer ${c.token}` } };
  },
  setSettings: (s: Partial<Settings>) => request('/me/settings', { method: 'POST', body: JSON.stringify(s) }),  syncPremium: () => request<{ premium: boolean }>('/me/sync-premium', { method: 'POST' }),
  setPushToken: (pushToken: string | null) =>
    request('/me/push-token', { method: 'POST', body: JSON.stringify({ pushToken }) }),
  track: (number: string, carrier?: string) =>
    request<TrackResult>(`/track?number=${encodeURIComponent(number)}${carrier ? `&carrier=${carrier}` : ''}`),
  list: (archived = false) => request<SavedPackage[]>(`/packages?archived=${archived ? 1 : 0}`),
  add: (trackingNumber: string, carrier?: string, label?: string) =>
    request<SavedPackage>('/packages', { method: 'POST', body: JSON.stringify({ trackingNumber, carrier, label }) }),
  get: (id: number) => request<SavedPackage>(`/packages/${id}`),
  refresh: (id: number) => request<SavedPackage>(`/packages/${id}/refresh`, { method: 'POST' }),
  registerLiveActivity: (id: number, pushToken: string) =>
    request(`/packages/${id}/live-activity`, { method: 'POST', body: JSON.stringify({ pushToken }) }),
  update: (id: number, patch: { label?: string | null; archived?: boolean; notify?: 'all' | 'important' | 'off' }) =>
    request(`/packages/${id}`, { method: 'PATCH', body: JSON.stringify(patch) }),
  remove: (id: number) => request(`/packages/${id}`, { method: 'DELETE' })
};
