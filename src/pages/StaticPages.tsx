import React, { useEffect, useState } from 'react';
import { CheckCircle2, ShieldCheck, XCircle } from 'lucide-react';
import { AuthModal } from '../components/AuthModal';
import { MobileTabBar } from '../components/MobileTabBar';
import { WorldSwitcher } from '../components/WorldSwitcher';

function StaticShell({
  title,
  activeWorld = 'status',
  children,
}: {
  title: string;
  activeWorld?: 'compiler' | 'practice' | 'workspace' | 'templates' | 'status';
  children: React.ReactNode;
}) {
  const [showAuth, setShowAuth] = useState(false);

  return (
    <div className="min-h-screen flex flex-col animate-bc-fade" style={{ backgroundColor: 'var(--bc-bg)' }}>
      <WorldSwitcher activeWorld={activeWorld} onOpenAuth={() => setShowAuth(true)} />

      <main className="flex-1 max-w-3xl w-full mx-auto px-4 sm:px-6 py-8 pb-24 md:pb-10 space-y-5">
        <h1 className="text-2xl font-semibold">{title}</h1>
        <div className="space-y-4 text-sm leading-relaxed" style={{ color: 'var(--bc-text-secondary)' }}>
          {children}
        </div>
      </main>

      {showAuth && <AuthModal onClose={() => setShowAuth(false)} />}
      <MobileTabBar active="explore" />
    </div>
  );
}

export function AboutPage() {
  return (
    <StaticShell title="About Box Code">
      <p>
        Box Code is a unified coding platform combining a 15-language Compiler IDE, 508 verified Practice interview problems (L1–L4), an encrypted PIN-gated Workspace Vault, and ephemeral Teacher Rooms.
      </p>
      <p>
        Built on CodeMirror 6 for native desktop &amp; mobile ergonomics, paired with isolated sandboxed execution across C, C++, Rust, Go, Python, JavaScript, TypeScript, Java, Ruby, PHP, Lua, Perl, Bash, SQL, and live HTML/CSS/JS split previews.
      </p>
      <p>
        Press <kbd className="px-1.5 py-0.5 rounded bg-slate-800 border border-slate-700 text-xs font-mono">⌘K</kbd> anywhere to jump across problems, languages, templates, and saved workspace tools.
      </p>
    </StaticShell>
  );
}

export function PrivacyPage() {
  return (
    <StaticShell title="Privacy Policy">
      <p>
        <strong style={{ color: 'var(--bc-text)' }}>Zero tracking.</strong> Box Code uses no analytics cookies, no ad trackers, and no third-party telemetry.
      </p>
      <p>
        <strong style={{ color: 'var(--bc-text)' }}>Local drafts &amp; Encrypted Vault.</strong> Your editor tabs live locally in browser storage, and Workspace Vault files are encrypted client-side with your 1-PIN passcode.
      </p>
      <p>
        <strong style={{ color: 'var(--bc-text)' }}>Shared URLs &amp; Rooms.</strong> Code is only stored server-side when you explicitly tap Share (read-only links expire after 30 days) or when you join an ephemeral Teacher Room.
      </p>
    </StaticShell>
  );
}

export function StatusPage() {
  const [status, setStatus] = useState<{
    ok: boolean;
    status: string;
    uptimeSec: number;
    engine: string;
    database?: string;
    runtimes: Record<string, boolean>;
    problemsCount: number;
    activeRooms: number;
    auth?: {
      provider: string;
      supabaseConfigured: boolean;
    };
  } | null>(null);

  useEffect(() => {
    fetch('/api/status')
      .then((r) => (r.ok ? r.json() : null))
      .then(setStatus)
      .catch(() => setStatus(null));
  }, []);

  const supabaseActive = Boolean(status?.auth?.supabaseConfigured);

  return (
    <StaticShell title="System Status" activeWorld="status">
      {!status ? (
        <p>Checking compiler, practice &amp; Supabase health...</p>
      ) : (
        <div className="space-y-4">
          <div
            className="p-4 rounded-xl border flex items-center justify-between"
            style={{ backgroundColor: 'var(--bc-surface)', borderColor: 'var(--bc-border)' }}
          >
            <div>
              <div className="font-semibold" style={{ color: 'var(--bc-text)' }}>
                Compiler &amp; Execution Engine ({status.engine})
              </div>
              <div className="text-xs mt-0.5">
                Uptime: {status.uptimeSec}s &middot; Practice Problems: {status.problemsCount} &middot; Active Rooms: {status.activeRooms}
              </div>
            </div>
            <span className="text-xs font-semibold text-[#34D399] uppercase">{status.status}</span>
          </div>

          {status.auth && (
            <div
              className="p-4 rounded-xl border space-y-2"
              style={{ backgroundColor: 'var(--bc-surface)', borderColor: 'var(--bc-border)' }}
            >
              <div className="flex items-center justify-between">
                <div className="font-semibold flex items-center gap-2" style={{ color: 'var(--bc-text)' }}>
                  <ShieldCheck className="w-4 h-4 text-emerald-400" />
                  <span>Supabase Auth &amp; Postgres Database</span>
                </div>
                <span
                  className={`px-2 py-0.5 rounded-full text-[11px] font-mono font-semibold uppercase ${
                    supabaseActive
                      ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                      : 'bg-slate-800 text-slate-300 border border-slate-700'
                  }`}
                >
                  {supabaseActive ? 'Connected' : 'Unconfigured'}
                </span>
              </div>

              <p className="text-xs text-slate-400">
                Powered end-to-end by Supabase Auth (GoTrue JWTs + Email OTP + Password Auth) and Supabase Postgres (<code className="text-slate-200">profiles</code>, <code className="text-slate-200">problems</code>, <code className="text-slate-200">submissions</code>, <code className="text-slate-200">practice_sessions</code>, <code className="text-slate-200">rooms</code>, <code className="text-slate-200">shares</code>, <code className="text-slate-200">workspace_files</code>).
              </p>
            </div>
          )}

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {Object.entries(status.runtimes).map(([lang, ok]) => (
              <div
                key={lang}
                className="p-3 rounded-lg border flex items-center justify-between text-xs font-mono-code"
                style={{ backgroundColor: 'var(--bc-surface)', borderColor: 'var(--bc-border)' }}
              >
                <span className="uppercase font-semibold">{lang}</span>
                {ok ? (
                  <CheckCircle2 className="w-4 h-4 text-[#34D399]" />
                ) : (
                  <XCircle className="w-4 h-4 text-[#F87171]" />
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </StaticShell>
  );
}
