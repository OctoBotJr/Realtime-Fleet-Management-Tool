import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import type { User } from '@/lib/types';

interface AuthCtx {
  user: User | null;
  token: string | null;
  signIn: (token: string, user: User) => void;
  signOut: () => void;
}

const Ctx = createContext<AuthCtx | null>(null);
const T_KEY = 'ap-token';
const U_KEY = 'ap-user';

function readUser(): User | null {
  try {
    const raw = localStorage.getItem(U_KEY);
    return raw ? (JSON.parse(raw) as User) : null;
  } catch {
    return null;
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [token, setToken] = useState<string | null>(() => localStorage.getItem(T_KEY));
  const [user, setUser] = useState<User | null>(readUser);

  const signIn = useCallback((tok: string, u: User) => {
    localStorage.setItem(T_KEY, tok);
    localStorage.setItem(U_KEY, JSON.stringify(u));
    setToken(tok);
    setUser(u);
  }, []);

  const signOut = useCallback(() => {
    localStorage.removeItem(T_KEY);
    localStorage.removeItem(U_KEY);
    setToken(null);
    setUser(null);
  }, []);

  const value = useMemo(() => ({ user, token, signIn, signOut }), [user, token, signIn, signOut]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
