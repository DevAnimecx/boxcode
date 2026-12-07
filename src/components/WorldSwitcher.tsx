import React, { useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Code2,
  Folder,
  Layers,
  LogIn,
  LogOut,
  Search,
  ShieldCheck,
  Terminal,
} from 'lucide-react';
import { useBoxAuth } from '../auth/supabaseAuth';
import { Link } from '../utils/router';
import { AccountModal } from './AccountModal';
import { openCommandPalette } from './CommandPalette';

interface WorldSwitcherProps {
  activeWorld: 'compiler' | 'practice' | 'workspace' | 'templates' | 'status';
  onOpenAuth?: () => void;
}

export function WorldSwitcher({ activeWorld, onOpenAuth }: WorldSwitcherProps) {
  const { isSignedIn, displayName, avatarUrl, role, syncError, retrySync, signOut } = useBoxAuth();
  const [showAccount, setShowAccount] = useState(false);
  const isPractice = activeWorld === 'practice';
  const isWorkspace = activeWorld === 'workspace';
  const isTemplates = activeWorld === 'templates';

  const brandColor = isPractice
    ? '#10B981'
    : isWorkspace
      ? '#F59E0B'
      : isTemplates
        ? '#0EA5E9'
        : '#4F46E5';
  const borderColor = isPractice
    ? 'rgba(16,185,129,0.22)'
    : isWorkspace
      ? 'rgba(245,158,11,0.22)'
      : 'rgba(79,70,229,0.22)';

  return (
    <div
      className="flex items-center justify-between gap-2 px-2.5 sm:px-4 py-1.5 sm:py-2 border-b text-xs shrink-0"
      style={{
        backgroundColor: isPractice ? '#12121A' : '#0F0F14',
        borderColor,
      }}
    >
      <div className="flex items-center gap-1.5 sm:gap-3 min-w-0">
        <Link
          to="/"
          className="flex items-center gap-2 font-bold text-slate-100 hover:opacity-90 shrink-0"
          aria-label="Box Code Home"
        >
          <span
            className="w-7 h-7 sm:w-6 sm:h-6 rounded-lg sm:rounded-md flex items-center justify-center text-white"
            style={{ backgroundColor: brandColor }}
          >
            <Terminal className="w-3.5 h-3.5" />
          </span>
          <span className="hidden md:inline tracking-tight">Box Code</span>
        </Link>

        <div
          className="inline-flex items-center p-0.5 rounded-xl sm:rounded-lg border shrink-0"
          style={{
            backgroundColor: '#0A0A0F',
            borderColor: 'rgba(255,255,255,0.08)',
          }}
        >
          <Link
            to="/editor"
            className={`inline-flex items-center gap-1 sm:gap-1.5 px-2 sm:px-3 py-1 rounded-lg sm:rounded-md font-semibold transition-all ${
              activeWorld === 'compiler'
                ? 'bg-[#4F46E5] text-white shadow-[0_0_12px_rgba(79,70,229,0.45)]'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Code2 className="w-3.5 h-3.5 shrink-0" />
            <span className="text-[11px] sm:text-xs">Code</span>
            <span className="hidden sm:inline -ml-1">mpiler</span>
          </Link>
          <Link
            to="/practice"
            className={`inline-flex items-center gap-1 sm:gap-1.5 px-2 sm:px-3 py-1 rounded-lg sm:rounded-md font-semibold transition-all ${
              isPractice
                ? 'bg-[#10B981] text-slate-950 shadow-[0_0_12px_rgba(16,185,129,0.45)]'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <BookOpen className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden min-[380px]:inline text-[11px] sm:text-xs">Practice</span>
          </Link>
          <Link
            to="/workspace"
            className={`inline-flex items-center gap-1 sm:gap-1.5 px-2 sm:px-3 py-1 rounded-lg sm:rounded-md font-semibold transition-all ${
              isWorkspace
                ? 'bg-[#F59E0B] text-slate-950 shadow-[0_0_12px_rgba(245,158,11,0.45)]'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Folder className="w-3.5 h-3.5 shrink-0" />
            <span className="sm:hidden text-[11px]">Vault</span>
            <span className="hidden sm:inline">Workspace</span>
          </Link>
          <Link
            to="/templates"
            className={`hidden md:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md font-semibold transition-all ${
              isTemplates
                ? 'bg-sky-500 text-slate-950 shadow-[0_0_12px_rgba(14,165,233,0.4)]'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            <span>Templates</span>
          </Link>
        </div>

        <button
          type="button"
          onClick={openCommandPalette}
          className="hidden lg:inline-flex items-center gap-2 px-2.5 py-1 rounded-lg border border-slate-800 bg-[#0A0A0F] hover:border-indigo-500/50 text-slate-400 hover:text-slate-200 transition-colors"
          title="Search 508 problems, 15 languages & commands (Cmd/Ctrl+K)"
        >
          <Search className="w-3 h-3 text-indigo-400" />
          <span className="text-[11px]">Jump anywhere…</span>
          <kbd className="px-1 py-0.2 rounded bg-slate-800 text-[10px] font-mono text-slate-400">
            ⌘K
          </kbd>
        </button>
      </div>

      <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
        <button
          type="button"
          onClick={openCommandPalette}
          className="lg:hidden inline-flex items-center justify-center w-8 h-8 sm:w-7 sm:h-7 rounded-lg border border-slate-800 bg-[#0A0A0F] text-slate-300 hover:border-indigo-500/50 active:scale-95 transition-transform"
          title="Search 508 problems & 15 languages (Cmd/Ctrl+K)"
          aria-label="Open command palette"
        >
          <Search className="w-3.5 h-3.5 text-indigo-400" />
        </button>

        <Link
          to="/status"
          className={`hidden md:inline-flex items-center gap-1.5 px-2 py-1 rounded transition-colors ${
            activeWorld === 'status'
              ? 'text-emerald-300 bg-emerald-500/10'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
          <span>Status</span>
        </Link>

        {syncError && (
          <button
            type="button"
            onClick={() => retrySync()}
            className="inline-flex items-center gap-1 px-2 py-1 rounded bg-rose-500/15 border border-rose-500/30 text-rose-300 hover:bg-rose-500/25"
            title={`${syncError} — Click to retry`}
          >
            <AlertTriangle className="w-3 h-3" />
            <span className="hidden sm:inline">Retry Sync</span>
          </button>
        )}

        {isSignedIn ? (
          <div className="flex items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={() => setShowAccount(true)}
              className="inline-flex items-center gap-1.5 pl-1 pr-2.5 py-0.5 rounded-full bg-slate-800/80 hover:bg-slate-800 border border-slate-700 text-slate-200 transition-colors"
              title="Account & Workspace Vault"
            >
              {avatarUrl ? (
                <img
                  src={avatarUrl}
                  alt={displayName || 'Account'}
                  className="w-5 h-5 rounded-full object-cover"
                />
              ) : (
                <span className="w-5 h-5 rounded-full bg-indigo-500/30 border border-indigo-400/40 text-indigo-200 text-[10px] font-bold inline-flex items-center justify-center">
                  {(displayName || 'U').slice(0, 1).toUpperCase()}
                </span>
              )}
              <span className="hidden sm:inline max-w-[110px] truncate">{displayName}</span>
              {role ? (
                <span className="hidden md:inline uppercase text-[10px] text-emerald-400">
                  · {role}
                </span>
              ) : null}
              <ShieldCheck className="w-3 h-3 text-emerald-400 shrink-0" />
            </button>
            <button
              type="button"
              onClick={() => signOut()}
              className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-700 text-slate-300 hover:bg-slate-800"
              title="Sign out"
            >
              <LogOut className="w-3 h-3" />
              <span className="hidden lg:inline">Sign out</span>
            </button>
          </div>
        ) : onOpenAuth ? (
          <button
            onClick={onOpenAuth}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 sm:py-1 rounded-lg sm:rounded-md font-semibold text-white active:scale-95 transition-transform"
            style={{ backgroundColor: isPractice ? '#059669' : isWorkspace ? '#D97706' : '#4F46E5' }}
          >
            <LogIn className="w-3.5 h-3.5" />
            <span className="hidden min-[380px]:inline">Sign in</span>
          </button>
        ) : null}
      </div>
      {showAccount && <AccountModal onClose={() => setShowAccount(false)} />}
    </div>
  );
}
