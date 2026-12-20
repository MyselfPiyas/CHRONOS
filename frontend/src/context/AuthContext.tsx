import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api } from '../api/client';
import { readStoredToken, writeStoredToken } from '../auth/session';
import type { AuthUser } from '../api/types';

interface AuthContextValue {
  user: AuthUser | null;
  token: string | null;
  loading: boolean;
  login: (email: string, password: string, remember: boolean) => Promise<void>;
  register: (name: string, email: string, password: string, remember: boolean) => Promise<void>;
  acceptToken: (token: string, remember?: boolean) => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [token, setToken] = useState<string | null>(readStoredToken);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState<boolean>(Boolean(readStoredToken()));

  useEffect(() => {
    const existing = readStoredToken();
    if (!existing) {
      setLoading(false);
      return;
    }
    api
      .me(existing)
      .then((u) => {
        setUser(u);
        setToken(existing);
      })
      .catch(() => {
        writeStoredToken(null);
        setUser(null);
        setToken(null);
      })
      .finally(() => setLoading(false));
  }, []);

  const login = useCallback(async (email: string, password: string, remember: boolean) => {
    const res = await api.login({ email, password, remember });
    writeStoredToken(res.token, remember);
    setToken(res.token);
    setUser(res.user);
  }, []);

  const register = useCallback(async (name: string, email: string, password: string, remember: boolean) => {
    const res = await api.register({ name, email, password, remember });
    writeStoredToken(res.token, remember);
    setToken(res.token);
    setUser(res.user);
  }, []);

  const acceptToken = useCallback(async (incomingToken: string, remember = true) => {
    const u = await api.me(incomingToken);
    writeStoredToken(incomingToken, remember);
    setToken(incomingToken);
    setUser(u);
  }, []);

  const logout = useCallback(async () => {
    const current = readStoredToken();
    if (current) {
      try {
        await api.logout(current);
      } catch {
        // ignore network error on logout
      }
    }
    writeStoredToken(null);
    setToken(null);
    setUser(null);
  }, []);

  return (
    <AuthContext.Provider value={{ user, token, loading, login, register, acceptToken, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
