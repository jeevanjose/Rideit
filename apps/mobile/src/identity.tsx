import { createContext, useContext, useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { api, ApiError } from './api';

export type Vehicle = { id: string; plate: string; model: string; seats: number; coverPhoto?: string;
  coverOriginal?: string; interiorPhoto?: string; photos?: string[] };
export type Profile = { name: string; email: string; phone: string; address: string; organisation: string;
  referral: string; referralCode: string; vehicles: Vehicle[]; photo?: string; city?: string };
type Identity = { id: string; profile: Profile; role: 'member' | 'admin'; publicId: string | null; createdAt: number | null };
type Session = Identity & { token: string; recovery?: string };

const storageKey = 'ridemate.session';
const store = async (token?: string) => {
  if (Platform.OS === 'web') return;
  if (token) await SecureStore.setItemAsync(storageKey, token);
  else await SecureStore.deleteItemAsync(storageKey);
};

function useIdentityState() {
  const [session, setSession] = useState<Session>();
  const [pending, setPending] = useState<Session>();
  const [demo, setDemo] = useState(false);
  const [loading, setLoading] = useState(Platform.OS !== 'web');

  useEffect(() => {
    let alive = true;
    async function restore() {
      try {
        const token = await SecureStore.getItemAsync(storageKey);
        if (!token) return;
        const identity = await api<Identity>('/account/me', { token });
        if (alive) setSession({ ...identity, token });
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) await store().catch(() => undefined);
      } finally { if (alive) setLoading(false); }
    }
    if (Platform.OS !== 'web') void restore();
    return () => { alive = false; };
  }, []);

  async function authenticate(mode: 'login' | 'register' | 'admin-login', body: unknown) {
    const { recovery, ...account } = await api<Session>('/account/' + mode, { method: 'POST', body });
    if (recovery) setPending(account);
    else {
      await store(account.token).catch(() => undefined);
      setDemo(false);
      setSession(account);
    }
    return recovery;
  }

  async function completeRegistration() {
    if (!pending) return;
    await store(pending.token).catch(() => undefined);
    setDemo(false);
    setSession(pending);
    setPending(undefined);
  }

  async function changeProfile(profile: Profile) {
    if (!session) throw new Error('Sign in to update your profile.');
    const updated = await api<Identity>('/account/me', { token: session.token, method: 'PATCH', body: profile });
    setSession({ ...session, ...updated });
    return updated.profile;
  }

  async function logout() {
    if (session) await api('/account/logout', { method: 'POST', token: session.token }).catch(() => undefined);
    await store().catch(() => undefined);
    setSession(undefined);
    setDemo(false);
  }

  return { session, demo, setDemo, loading, authenticate, completeRegistration, changeProfile, logout };
}

const IdentityContext = createContext<ReturnType<typeof useIdentityState> | null>(null);
export function IdentityProvider({ children }: { children: ReactNode }) {
  return <IdentityContext.Provider value={useIdentityState()}>{children}</IdentityContext.Provider>;
}
export function useIdentity() {
  const value = useContext(IdentityContext);
  if (!value) throw new Error('IdentityProvider is required.');
  return value;
}

