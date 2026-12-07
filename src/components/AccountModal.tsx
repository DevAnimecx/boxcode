import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  FolderLock,
  GraduationCap,
  ShieldCheck,
  Target,
  User,
  Users,
  X,
} from 'lucide-react';
import { useBoxAuth } from '../auth/supabaseAuth';
import { useAuthStore } from '../store/useAuthStore';
import { navigate } from '../utils/router';

interface AccountSummary {
  user: {
    id: string;
    name: string;
    email: string;
    role: 'student' | 'teacher' | 'admin';
    supabaseLinked?: boolean;
    createdAt: number;
  };
  hasWorkspacePasscode: boolean;
  workspacePasscodeSetAt: number | null;
  practiceSolvedCount: number;
  practiceTotalCount: number;
  totalSubmissions: number;
  roomsCount: number;
}

export function AccountModal({ onClose }: { onClose: () => void }) {
  const { displayName, email, avatarUrl, isSupabase, syncError, retrySync, signOut } = useBoxAuth();
  const authHeaders = useAuthStore((s) => s.authHeaders);
  const setSession = useAuthStore((s) => s.setSession);

  const [summary, setSummary] = useState<AccountSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [switchingRole, setSwitchingRole] = useState(false);

  useEffect(() => {
    fetch('/api/auth/account-summary', {
      headers: { ...authHeaders() },
      credentials: 'include',
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.user) setSummary(d);
      })
      .finally(() => setLoading(false));
  }, [authHeaders]);

  const handleRoleSwitch = async (role: 'student' | 'teacher') => {
    if (!summary || summary.user.role === role || summary.user.role === 'admin') return;
    setSwitchingRole(true);
    try {
      const res = await fetch('/api/auth/role', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders() },
        credentials: 'include',
        body: JSON.stringify({ role }),
      });
      const data = await res.json();
      if (res.ok && data.user && data.accessToken) {
        setSession(data.user, data.accessToken);
        setSummary((prev) =>
          prev ? { ...prev, user: { ...prev.user, role: data.user.role } } : prev
        );
      }
    } finally {
      setSwitchingRole(false);
    }
  };

  const pct =
    summary && summary.practiceTotalCount > 0
      ? Math.round((summary.practiceSolvedCount / summary.practiceTotalCount) * 100)
      : 0;

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-sm p-0 sm:p-4 animate-bc-fade">
      <div className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl border border-slate-800 bg-[#14141D] text-slate-100 shadow-2xl overflow-hidden animate-bc-slide-up pb-[env(safe-area-inset-bottom,0px)] sm:pb-0">
        <div className="w-10 h-1 rounded-full bg-slate-600/60 mx-auto mt-2.5 sm:hidden" />
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-800 bg-[#181824]">
          <div className="flex items-center gap-3 min-w-0">
            {avatarUrl ? (
              <img
                src={avatarUrl}
                alt={displayName || 'User'}
                className="w-10 h-10 rounded-full border border-indigo-500/40 object-cover"
              />
            ) : (
              <div className="w-10 h-10 rounded-full bg-indigo-500/20 border border-indigo-500/40 flex items-center justify-center text-indigo-300">
                <User className="w-5 h-5" />
              </div>
            )}
            <div className="min-w-0">
              <div className="font-bold text-sm truncate flex items-center gap-1.5">
                <span>{summary?.user.name || displayName}</span>
                <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
              </div>
              <div className="text-xs text-slate-400 truncate">{summary?.user.email || email}</div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-400"
            aria-label="Close account hub"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {syncError && (
            <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 flex items-center justify-between gap-2 text-xs text-rose-200">
              <span>{syncError}</span>
              <button
                type="button"
                onClick={() => retrySync()}
                className="px-2.5 py-1 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 font-semibold shrink-0"
              >
                Retry Sync
              </button>
            </div>
          )}

          {loading ? (
            <div className="py-8 text-center text-xs text-slate-400">
              Loading your Supabase account &amp; vault status...
            </div>
          ) : (
            <>
              {/* Role Selector */}
              {summary && summary.user.role !== 'admin' && (
                <div className="space-y-1.5">
                  <div className="text-xs text-slate-400 font-medium">Account Mode</div>
                  <div className="grid grid-cols-2 gap-2">
                    {(['student', 'teacher'] as const).map((r) => (
                      <button
                        key={r}
                        type="button"
                        disabled={switchingRole}
                        onClick={() => handleRoleSwitch(r)}
                        className={`py-2 px-3 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 transition-all ${
                          summary.user.role === r
                            ? 'border-indigo-500 bg-indigo-500/20 text-indigo-200'
                            : 'border-slate-800 bg-[#0D0D14] text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        <GraduationCap className="w-3.5 h-3.5" />
                        <span className="capitalize">{r}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* One Account, One Workspace Passcode Status */}
              <div className="rounded-xl border border-slate-800 bg-[#0D0D14] p-3.5 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                      summary?.hasWorkspacePasscode
                        ? 'bg-amber-500/15 text-amber-400'
                        : 'bg-slate-800 text-slate-400'
                    }`}
                  >
                    <FolderLock className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-slate-100">
                      Workspace Vault (1 Account · 1 PIN)
                    </div>
                    <div className="text-[11px] text-slate-400">
                      {summary?.hasWorkspacePasscode ? (
                        <span className="text-emerald-400 inline-flex items-center gap-1">
                          <CheckCircle2 className="w-3 h-3" />
                          Passcode bound &amp; active
                        </span>
                      ) : (
                        'No passcode set yet'
                      )}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    navigate('/workspace');
                  }}
                  className="px-3 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 text-amber-300 text-xs font-semibold shrink-0"
                >
                  {summary?.hasWorkspacePasscode ? 'Open Vault' : 'Set PIN'}
                </button>
              </div>

              {/* Practice Mastery */}
              {summary && (
                <div className="rounded-xl border border-slate-800 bg-[#0D0D14] p-3.5 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-200 flex items-center gap-1.5">
                      <Target className="w-3.5 h-3.5 text-emerald-400" />
                      Practice Mastery
                    </span>
                    <span className="font-mono text-emerald-400">
                      {summary.practiceSolvedCount} / {summary.practiceTotalCount} ({pct}%)
                    </span>
                  </div>
                  <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden">
                    <div
                      className="h-full bg-emerald-500 rounded-full transition-all"
                      style={{ width: `${Math.min(100, Math.max(2, pct))}%` }}
                    />
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-slate-400">
                    <span>{summary.totalSubmissions} total submissions</span>
                    <span className="inline-flex items-center gap-1">
                      <Users className="w-3 h-3" />
                      {summary.roomsCount} rooms
                    </span>
                  </div>
                </div>
              )}

              {/* Auth Status */}
              <div className="flex items-center justify-between text-[11px] px-3 py-2 rounded-lg border border-slate-800 bg-[#0D0D14] text-slate-400">
                <span>Authentication &amp; Database</span>
                <span className="font-mono text-emerald-300">
                  {isSupabase ? 'Supabase Auth · Postgres' : 'Box Code Session'}
                </span>
              </div>

              <div className="flex items-center justify-between pt-1">
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    navigate('/practice');
                  }}
                  className="text-xs text-emerald-400 hover:underline font-medium"
                >
                  Go to Practice →
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    await signOut();
                    onClose();
                  }}
                  className="text-xs text-rose-400 hover:underline font-medium"
                >
                  Sign out
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
