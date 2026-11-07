import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { api } from './api';
import { setFormatPrefs } from './format';
import type { Settings, User } from './types';

interface AuthCtx {
  user: User | null;
  settings: Settings | null;
  ready: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (name: string, email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  refreshSettings: () => Promise<void>;
}

const Ctx = createContext<AuthCtx>(null as unknown as AuthCtx);
export const useAuth = () => useContext(Ctx);

function applyVisual(s: Settings) {
  setFormatPrefs(s);
  document.documentElement.dataset.accent = s.accent;
  document.documentElement.classList.toggle('reduced-motion', s.reducedMotion);
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [ready, setReady] = useState(false);

  const refreshSettings = useCallback(async () => {
    const r = await api.get<{ settings: Settings }>('/settings');
    applyVisual(r.settings);
    setSettings(r.settings);
  }, []);

  useEffect(() => {
    api.get<{ user: User }>('/auth/me')
      .then(async (r) => { setUser(r.user); await refreshSettings(); })
      .catch(() => setUser(null))
      .finally(() => setReady(true));
    const onUnauth = () => { setUser(null); setSettings(null); };
    window.addEventListener('fc27:unauthorized', onUnauth);
    return () => window.removeEventListener('fc27:unauthorized', onUnauth);
  }, [refreshSettings]);

  const login = async (email: string, password: string) => {
    const r = await api.post<{ user: User }>('/auth/login', { email, password });
    setUser(r.user);
    await refreshSettings();
  };
  const register = async (name: string, email: string, password: string) => {
    const r = await api.post<{ user: User }>('/auth/register', { name, email, password });
    setUser(r.user);
    await refreshSettings();
  };
  const logout = async () => {
    await api.post('/auth/logout');
    setUser(null);
    setSettings(null);
  };
  return <Ctx.Provider value={{ user, settings, ready, login, register, logout, refreshSettings }}>{children}</Ctx.Provider>;
}
