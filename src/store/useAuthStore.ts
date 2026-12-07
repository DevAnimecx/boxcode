import { create } from 'zustand';

export type AuthRole = 'student' | 'teacher' | 'admin';

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: AuthRole;
}

interface AuthState {
  user: AuthUser | null;
  accessToken: string | null;
  isHydrated: boolean;
  hydrate: () => Promise<void>;
  login: (email: string, password: string) => Promise<{ ok: boolean; error?: string }>;
  register: (opts: {
    name: string;
    email: string;
    password: string;
    role: 'student' | 'teacher';
  }) => Promise<{ ok: boolean; error?: string }>;
  logout: () => Promise<void>;
  setSession: (user: AuthUser, accessToken: string) => void;
  authHeaders: () => Record<string, string>;
}

const TOKEN_KEY = 'boxcode_jwt_v2';

export const useAuthStore = create<AuthState>((set, get) => ({
  user: null,
  accessToken: typeof localStorage !== 'undefined' ? localStorage.getItem(TOKEN_KEY) : null,
  isHydrated: false,

  hydrate: async () => {
    const token = get().accessToken;
    try {
      const res = await fetch('/api/auth/me', {
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
        credentials: 'include',
      });
      if (res.ok) {
        const data = (await res.json()) as { user: AuthUser | null };
        set({ user: data.user, isHydrated: true });
        return;
      }
    } catch {
      // offline or unreachable
    }
    set({ isHydrated: true });
  },

  login: async (email, password) => {
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ email, password }),
      });
      const data = await res.json();
      if (!res.ok) return { ok: false, error: data.error || 'Login failed' };
      localStorage.setItem(TOKEN_KEY, data.accessToken);
      set({ user: data.user, accessToken: data.accessToken, isHydrated: true });
      return { ok: true };
    } catch {
      return { ok: false, error: 'Network error' };
    }
  },

  register: async ({ name, email, password, role }) => {
    try {
      const res = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ name, email, password, role }),
      });
      const data = await res.json();
      if (!res.ok) return { ok: false, error: data.error || 'Registration failed' };
      localStorage.setItem(TOKEN_KEY, data.accessToken);
      set({ user: data.user, accessToken: data.accessToken, isHydrated: true });
      return { ok: true };
    } catch {
      return { ok: false, error: 'Network error' };
    }
  },

  logout: async () => {
    localStorage.removeItem(TOKEN_KEY);
    set({ user: null, accessToken: null });
    try {
      await fetch('/api/auth/logout', { method: 'POST', credentials: 'include' });
    } catch {
      // ignore
    }
  },

  setSession: (user, accessToken) => {
    localStorage.setItem(TOKEN_KEY, accessToken);
    set({ user, accessToken, isHydrated: true });
  },

  authHeaders: (): Record<string, string> => {
    const token = get().accessToken;
    return token ? { Authorization: `Bearer ${token}` } : {};
  },
}));
