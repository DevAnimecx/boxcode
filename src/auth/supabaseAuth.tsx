import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { AuthModal } from '../components/AuthModal';
import { HAS_SUPABASE_CONFIG, supabase } from '../lib/supabase';
import { useAuthStore } from '../store/useAuthStore';
import { navigate } from '../utils/router';

const PENDING_ROLE_KEY = 'boxcode_pending_auth_role';

export function setPendingAuthRole(role: 'student' | 'teacher') {
  try {
    sessionStorage.setItem(PENDING_ROLE_KEY, role);
  } catch {
    // ignore
  }
}

function consumePendingAuthRole(): 'student' | 'teacher' | undefined {
  try {
    const val = sessionStorage.getItem(PENDING_ROLE_KEY);
    if (val === 'student' || val === 'teacher') {
      sessionStorage.removeItem(PENDING_ROLE_KEY);
      return val;
    }
  } catch {
    // ignore
  }
  return undefined;
}

export interface BoxAuthState {
  isLoaded: boolean;
  isSignedIn: boolean;
  isSupabase: boolean;
  userId: string | null;
  displayName: string | null;
  email: string | null;
  avatarUrl: string | null;
  role: string | null;
  syncError: string | null;
  retrySync: () => Promise<void>;
  signOut: () => Promise<void>;
}

const BoxAuthContext = createContext<BoxAuthState>({
  isLoaded: true,
  isSignedIn: false,
  isSupabase: false,
  userId: null,
  displayName: null,
  email: null,
  avatarUrl: null,
  role: null,
  syncError: null,
  retrySync: async () => {},
  signOut: async () => {},
});

function SupabaseAuthBridge({ children }: { children: React.ReactNode }) {
  const localUser = useAuthStore((s) => s.user);
  const setSession = useAuthStore((s) => s.setSession);
  const localLogout = useAuthStore((s) => s.logout);

  const [sbSession, setSbSession] = useState<Session | null>(null);
  const [isLoaded, setIsLoaded] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const lastSyncedTokenRef = useRef<string | null>(null);

  const syncWithBackend = useCallback(
    async (session: Session | null, force = false) => {
      if (!session) {
        lastSyncedTokenRef.current = null;
        setSyncError(null);
        if (useAuthStore.getState().user) {
          await localLogout().catch(() => {});
        }
        return;
      }

      if (!force && lastSyncedTokenRef.current === session.access_token && useAuthStore.getState().user) {
        return;
      }

      lastSyncedTokenRef.current = session.access_token;
      setSyncError(null);

      try {
        const pendingRole = consumePendingAuthRole();
        const res = await fetch('/api/auth/supabase-sync', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${session.access_token}`,
          },
          credentials: 'include',
          body: JSON.stringify(pendingRole ? { role: pendingRole } : {}),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          lastSyncedTokenRef.current = null;
          setSyncError(data.error || `Supabase sync failed (${res.status})`);
          return;
        }
        if (data.user && data.accessToken) {
          setSession(data.user, data.accessToken);
        }
      } catch {
        lastSyncedTokenRef.current = null;
        setSyncError('Network error syncing Supabase session');
      }
    },
    [localLogout, setSession]
  );

  useEffect(() => {
    let active = true;

    supabase.auth
      .getSession()
      .then(async ({ data }) => {
        if (!active) return;
        setSbSession(data.session);
        await syncWithBackend(data.session);
        if (active) setIsLoaded(true);
      })
      .catch(() => {
        if (active) setIsLoaded(true);
      });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!active) return;
      setSbSession(nextSession);
      syncWithBackend(nextSession).finally(() => {
        if (active) setIsLoaded(true);
      });
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [syncWithBackend]);

  const sbUser = sbSession?.user || null;
  const meta = (sbUser?.user_metadata || {}) as Record<string, unknown>;
  const signedIn = Boolean(sbUser || localUser);
  const displayName =
    localUser?.name ||
    (typeof meta.full_name === 'string' && meta.full_name) ||
    (typeof meta.name === 'string' && meta.name) ||
    sbUser?.email?.split('@')[0] ||
    null;
  const email = localUser?.email || sbUser?.email || null;
  const role =
    localUser?.role ||
    (typeof meta.role === 'string' ? meta.role : signedIn ? 'student' : null);
  const avatarUrl =
    typeof meta.avatar_url === 'string' ? meta.avatar_url : null;

  return (
    <BoxAuthContext.Provider
      value={{
        isLoaded,
        isSignedIn: signedIn,
        isSupabase: true,
        userId: localUser?.id || sbUser?.id || null,
        displayName,
        email,
        avatarUrl,
        role,
        syncError,
        retrySync: () => syncWithBackend(sbSession, true),
        signOut: async () => {
          lastSyncedTokenRef.current = null;
          setSyncError(null);
          setSbSession(null);
          await supabase.auth.signOut().catch(() => {});
          await localLogout();
        },
      }}
    >
      {children}
    </BoxAuthContext.Provider>
  );
}

function LocalAuthBridge({ children }: { children: React.ReactNode }) {
  const { user, isHydrated, logout } = useAuthStore();
  return (
    <BoxAuthContext.Provider
      value={{
        isLoaded: isHydrated,
        isSignedIn: Boolean(user),
        isSupabase: false,
        userId: user?.id || null,
        displayName: user?.name || null,
        email: user?.email || null,
        avatarUrl: null,
        role: user?.role || null,
        syncError: null,
        retrySync: async () => {},
        signOut: logout,
      }}
    >
      {children}
    </BoxAuthContext.Provider>
  );
}

export function BoxAuthProvider({ children }: { children: React.ReactNode }) {
  if (HAS_SUPABASE_CONFIG) {
    return <SupabaseAuthBridge>{children}</SupabaseAuthBridge>;
  }
  return <LocalAuthBridge>{children}</LocalAuthBridge>;
}

export function useBoxAuth(): BoxAuthState {
  return useContext(BoxAuthContext);
}

export function AuthRoutePage({ mode }: { mode: 'sign-in' | 'sign-up' }) {
  return (
    <div className="min-h-screen bg-[#0F0F14] flex flex-col items-center justify-center p-4 gap-4">
      <AuthModal onClose={() => navigate('/editor')} initialMode={mode} isPageMode />
      <button
        type="button"
        onClick={() => navigate('/')}
        className="text-xs text-slate-400 hover:text-slate-200 underline"
      >
        ← Back to Box Code
      </button>
    </div>
  );
}
