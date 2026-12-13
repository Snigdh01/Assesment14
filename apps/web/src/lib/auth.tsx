'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { ApiError, apiRequest, clearSession, getStoredUser, storeSession } from './api';
import type { Role, User } from './types';

interface AuthContextValue {
  user: User | null;
  ready: boolean;
  authenticated: boolean;
  hasRole: (...roles: Role[]) => boolean;
  login: (email: string, password: string) => Promise<User>;
  register: (displayName: string, email: string, password: string) => Promise<User>;
  logout: () => Promise<void>;
  refresh: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

interface AuthPayload {
  user: User;
  tokens: { accessToken: string; refreshToken: string };
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    setUser(getStoredUser());
    setReady(true);
  }, []);

  const login = useCallback(async (email: string, password: string) => {
    const response = await apiRequest<AuthPayload>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password })
    });
    storeSession(response.data.user, response.data.tokens);
    setUser(response.data.user);
    return response.data.user;
  }, []);

  const register = useCallback(async (displayName: string, email: string, password: string) => {
    const response = await apiRequest<AuthPayload>('/auth/register', {
      method: 'POST',
      body: JSON.stringify({ displayName, email, password })
    });
    storeSession(response.data.user, response.data.tokens);
    setUser(response.data.user);
    return response.data.user;
  }, []);

  const logout = useCallback(async () => {
    try {
      const { getRefreshToken } = await import('./api');
      const refreshToken = getRefreshToken();
      if (refreshToken) await apiRequest('/auth/logout', { method: 'POST', body: JSON.stringify({ refreshToken }) });
    } catch (error) {
      if (!(error instanceof ApiError)) console.warn('Logout request failed', error);
    } finally {
      clearSession();
      setUser(null);
    }
  }, []);

  const refresh = useCallback(async () => {
    try {
      const response = await apiRequest<{ user: User }>('/auth/me');
      setUser(response.data.user);
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        clearSession();
        setUser(null);
      }
    }
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      ready,
      authenticated: Boolean(user),
      hasRole: (...roles: Role[]) => Boolean(user && roles.includes(user.role)),
      login,
      register,
      logout,
      refresh
    }),
    [user, ready, login, register, logout, refresh]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside AuthProvider');
  return context;
}
