'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { createContext, useCallback, useContext, useMemo } from 'react';
import { api } from './api';
import type { Me } from './types';

interface AuthContextValue {
  user: Me | null;
  isLoading: boolean;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const ME_KEY = ['auth', 'me'] as const;

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const qc = useQueryClient();
  const router = useRouter();
  const { data, isLoading } = useQuery({
    queryKey: ME_KEY,
    queryFn: () => api<Me>('/auth/me'),
    staleTime: 5 * 60_000,
    retry: false,
  });

  const logout = useCallback(async () => {
    await api('/auth/logout', { method: 'POST' }).catch(() => undefined);
    qc.clear();
    router.replace('/login');
  }, [qc, router]);

  const value = useMemo(() => ({ user: data ?? null, isLoading, logout }), [data, isLoading, logout]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}

/** For pages inside the app shell, where the user is guaranteed to be loaded. */
export function useUser(): Me {
  const { user } = useAuth();
  if (!user) throw new Error('useUser called before the user was loaded');
  return user;
}
