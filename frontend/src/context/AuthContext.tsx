import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { api, setApiToken, setUnauthorizedHandler } from '../api';
import type { AuthUser } from '../types';

const STORAGE_KEY = 'winterrescue_token';

interface AuthContextValue {
  user: AuthUser | null;
  token: string | null;
  loading: boolean;
  signingIn: boolean;
  login: (email: string, password: string) => Promise<AuthUser>;
  logout: (redirect?: boolean) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [token, setToken] = useState<string | null>(() => {
    try {
      return window.sessionStorage.getItem(STORAGE_KEY);
    } catch {
      return null;
    }
  });
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState<boolean>(Boolean(token));
  const [signingIn, setSigningIn] = useState<boolean>(false);
  const initializedRef = useRef(false);

  const logout = useCallback((redirect = true) => {
    setApiToken(null);
    setToken(null);
    setUser(null);
    try {
      window.sessionStorage.removeItem(STORAGE_KEY);
    } catch {
      // ignore storage errors
    }
    if (redirect) {
      window.location.hash = '/login';
    }
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => logout(true));
    return () => setUnauthorizedHandler(null);
  }, [logout]);

  // Restore session ONLY on initial mount when a token exists in sessionStorage
  useEffect(() => {
    if (initializedRef.current) return;
    initializedRef.current = true;
    let active = true;
    if (!token) {
      setApiToken(null);
      setUser(null);
      setLoading(false);
      return;
    }
    setApiToken(token);
    api
      .me()
      .then((res) => {
        if (!active) return;
        setUser(res.user);
      })
      .catch(() => {
        if (!active) return;
        logout(false);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [token, logout]);

  const login = useCallback(async (email: string, password: string) => {
    setSigningIn(true);
    try {
      const res = await api.login(email, password);
      setApiToken(res.token);
      try {
        window.sessionStorage.setItem(STORAGE_KEY, res.token);
      } catch {
        // ignore storage errors
      }
      setToken(res.token);
      setUser(res.user);
      return res.user;
    } finally {
      setSigningIn(false);
    }
  }, []);

  return (
    <AuthContext.Provider value={{ user, token, loading, signingIn, login, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
