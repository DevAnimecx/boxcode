import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  GraduationCap,
  KeyRound,
  Loader2,
  Mail,
  ShieldCheck,
  User,
  X,
} from 'lucide-react';
import { setPendingAuthRole, useBoxAuth } from '../auth/supabaseAuth';
import { HAS_SUPABASE_CONFIG, supabase } from '../lib/supabase';
import { useAuthStore } from '../store/useAuthStore';

interface AuthModalProps {
  onClose: () => void;
  defaultRole?: 'student' | 'teacher';
  subtitle?: string;
  initialTab?: 'otp' | 'password';
  initialMode?: 'sign-in' | 'sign-up';
  isPageMode?: boolean;
}

export function AuthModal({
  onClose,
  defaultRole = 'student',
  subtitle,
  initialMode = 'sign-in',
  isPageMode = false,
}: AuthModalProps) {
  const { isSignedIn } = useBoxAuth();
  const { login, register, setSession } = useAuthStore();

  const [tab, setTab] = useState<'sign-in' | 'sign-up'>(initialMode);
  const [step, setStep] = useState<'form' | 'verify-otp' | 'forgot-email'>('form');
  const [signInMethod, setSignInMethod] = useState<'password' | 'otp'>('password');

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [otpCode, setOtpCode] = useState('');
  const [role, setRole] = useState<'student' | 'teacher'>(defaultRole);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  useEffect(() => {
    if (isSignedIn) {
      onClose();
    }
  }, [isSignedIn, onClose]);

  const switchTab = (next: 'sign-in' | 'sign-up') => {
    setTab(next);
    setStep('form');
    setError(null);
    setInfoMsg(null);
    setOtpCode('');
  };

  const syncTokenNow = async (accessToken: string, userRole?: 'student' | 'teacher', name?: string) => {
    const res = await fetch('/api/auth/supabase-sync', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
      credentials: 'include',
      body: JSON.stringify({ role: userRole, name }),
    });
    const d = await res.json().catch(() => ({}));
    if (res.ok && d.user && d.accessToken) {
      setSession(d.user, d.accessToken);
      return true;
    }
    return false;
  };

  const handleSignInSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setInfoMsg(null);

    try {
      const cleanEmail = email.trim().toLowerCase();

      if (!HAS_SUPABASE_CONFIG) {
        const res = await login(cleanEmail, password);
        if (!res.ok) setError(res.error || 'Login failed');
        else onClose();
        return;
      }

      if (signInMethod === 'password') {
        const { data, error: sbErr } = await supabase.auth.signInWithPassword({
          email: cleanEmail,
          password,
        });
        if (sbErr) {
          setError(sbErr.message);
          return;
        }
        if (data.session) {
          await syncTokenNow(data.session.access_token);
          onClose();
        }
      } else {
        const { error: otpErr } = await supabase.auth.signInWithOtp({
          email: cleanEmail,
          options: {
            shouldCreateUser: false,
            emailRedirectTo: `${window.location.origin}/editor`,
          },
        });
        if (otpErr) {
          setError(otpErr.message);
          return;
        }
        setStep('verify-otp');
        setInfoMsg(`Check ${cleanEmail} for your sign-in link or verification code.`);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleSignUpSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setInfoMsg(null);

    try {
      const cleanEmail = email.trim().toLowerCase();
      const cleanName = fullName.trim() || cleanEmail.split('@')[0];

      if (!HAS_SUPABASE_CONFIG) {
        const res = await register({ name: cleanName, email: cleanEmail, password, role });
        if (!res.ok) setError(res.error || 'Registration failed');
        else onClose();
        return;
      }

      setPendingAuthRole(role);
      const { data, error: signUpErr } = await supabase.auth.signUp({
        email: cleanEmail,
        password,
        options: {
          data: { full_name: cleanName, role },
          emailRedirectTo: `${window.location.origin}/editor`,
        },
      });

      if (signUpErr) {
        setError(signUpErr.message);
        return;
      }

      if (data.session) {
        await syncTokenNow(data.session.access_token, role, cleanName);
        onClose();
        return;
      }

      setStep('verify-otp');
      setInfoMsg(`Verification code sent to ${cleanEmail}. Enter the code below or click the email link.`);
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const cleanEmail = email.trim().toLowerCase();
      const { data, error: vErr } = await supabase.auth.verifyOtp({
        email: cleanEmail,
        token: otpCode.trim(),
        type: 'email',
      });
      if (vErr) {
        setError(vErr.message);
        return;
      }
      if (data.session) {
        await syncTokenNow(data.session.access_token, role, fullName.trim() || undefined);
        onClose();
      }
    } finally {
      setBusy(false);
    }
  };

  const handleForgotSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setInfoMsg(null);
    try {
      const cleanEmail = email.trim().toLowerCase();
      const { error: resetErr } = await supabase.auth.resetPasswordForEmail(cleanEmail, {
        redirectTo: `${window.location.origin}/editor`,
      });
      if (resetErr) {
        setError(resetErr.message);
        return;
      }
      setInfoMsg(`Password reset link sent to ${cleanEmail}.`);
      setStep('form');
    } finally {
      setBusy(false);
    }
  };

  const card = (
    <div className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl border border-slate-800 bg-[#14141D] text-slate-100 shadow-2xl overflow-hidden animate-bc-slide-up pb-[env(safe-area-inset-bottom,0px)] sm:pb-0">
      {!isPageMode && <div className="w-10 h-1 rounded-full bg-slate-600/60 mx-auto mt-2.5 sm:hidden" />}

      <div className="flex items-center justify-between px-5 py-4 border-b border-slate-800 bg-[#181824]">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-500/35 flex items-center justify-center text-emerald-300 shrink-0">
            <ShieldCheck className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-bold truncate">
              {step === 'verify-otp'
                ? 'Verify your email'
                : step === 'forgot-email'
                  ? 'Reset your password'
                  : tab === 'sign-in'
                    ? 'Sign in to Box Code'
                    : 'Create your account'}
            </h2>
            <p className="text-[11px] text-slate-400 truncate">
              {subtitle || 'Supabase Auth · Sync 508 Practice problems, Rooms & 1-PIN Vault'}
            </p>
          </div>
        </div>
        {!isPageMode && (
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-400"
            aria-label="Close sign in"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      <div className="p-5 space-y-4">
        {step === 'form' && (
          <div className="grid grid-cols-2 p-1 rounded-xl bg-[#0D0D14] border border-slate-800 text-xs font-semibold">
            <button
              type="button"
              onClick={() => switchTab('sign-in')}
              className={`py-2 rounded-lg transition-colors ${
                tab === 'sign-in'
                  ? 'bg-[#4F46E5] text-white shadow-sm'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => switchTab('sign-up')}
              className={`py-2 rounded-lg transition-colors ${
                tab === 'sign-up'
                  ? 'bg-[#4F46E5] text-white shadow-sm'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Create Account
            </button>
          </div>
        )}

        {infoMsg && (
          <div className="p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-300 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{infoMsg}</span>
          </div>
        )}

        {error && (
          <div className="p-2.5 rounded-xl bg-rose-500/15 border border-rose-500/30 text-xs text-rose-200">
            {error}
          </div>
        )}

        {step === 'form' && tab === 'sign-in' && (
          <form onSubmit={handleSignInSubmit} className="space-y-3">
            {HAS_SUPABASE_CONFIG && (
              <div className="flex items-center justify-between text-[11px] text-slate-400">
                <span>Sign in method</span>
                <div className="inline-flex gap-1">
                  <button
                    type="button"
                    onClick={() => setSignInMethod('password')}
                    className={`px-2 py-0.5 rounded-md border ${
                      signInMethod === 'password'
                        ? 'border-indigo-500/50 bg-indigo-500/15 text-indigo-300'
                        : 'border-slate-800 text-slate-400'
                    }`}
                  >
                    Password
                  </button>
                  <button
                    type="button"
                    onClick={() => setSignInMethod('otp')}
                    className={`px-2 py-0.5 rounded-md border ${
                      signInMethod === 'otp'
                        ? 'border-indigo-500/50 bg-indigo-500/15 text-indigo-300'
                        : 'border-slate-800 text-slate-400'
                    }`}
                  >
                    Email Code
                  </button>
                </div>
              </div>
            )}

            <div>
              <label className="block text-xs text-slate-400 mb-1">Email address</label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-500 absolute left-3 top-2.5" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full pl-9 pr-3 py-2 rounded-xl bg-[#0D0D14] border border-slate-700 text-sm focus:outline-none focus:border-indigo-500"
                />
              </div>
            </div>

            {signInMethod === 'password' && (
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs text-slate-400">Password</label>
                  {HAS_SUPABASE_CONFIG && (
                    <button
                      type="button"
                      onClick={() => {
                        setStep('forgot-email');
                        setError(null);
                        setInfoMsg(null);
                      }}
                      className="text-[11px] text-indigo-400 hover:underline"
                    >
                      Forgot password?
                    </button>
                  )}
                </div>
                <div className="relative">
                  <KeyRound className="w-4 h-4 text-slate-500 absolute left-3 top-2.5" />
                  <input
                    type={showPw ? 'text' : 'password'}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Your password"
                    className="w-full pl-9 pr-9 py-2 rounded-xl bg-[#0D0D14] border border-slate-700 text-sm focus:outline-none focus:border-indigo-500"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPw((v) => !v)}
                    className="absolute right-2.5 top-2.5 text-slate-500 hover:text-slate-300"
                    aria-label="Toggle password visibility"
                  >
                    {showPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={busy}
              className="w-full py-2.5 rounded-xl bg-[#4F46E5] hover:bg-[#4338CA] text-white text-sm font-semibold disabled:opacity-50 inline-flex items-center justify-center gap-2 active:scale-[0.99] transition-all"
            >
              {busy && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>
                {busy
                  ? 'Signing in...'
                  : signInMethod === 'password'
                    ? 'Sign In'
                    : 'Send Login Code'}
              </span>
            </button>
          </form>
        )}

        {step === 'form' && tab === 'sign-up' && (
          <form onSubmit={handleSignUpSubmit} className="space-y-3">
            <div>
              <label className="block text-xs text-slate-400 mb-1">Full Name</label>
              <div className="relative">
                <User className="w-4 h-4 text-slate-500 absolute left-3 top-2.5" />
                <input
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Alex Sharma"
                  className="w-full pl-9 pr-3 py-2 rounded-xl bg-[#0D0D14] border border-slate-700 text-sm focus:outline-none focus:border-indigo-500"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs text-slate-400 mb-1">Account Role</label>
              <div className="grid grid-cols-2 gap-2">
                {(['student', 'teacher'] as const).map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setRole(r)}
                    className={`py-2 px-3 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors ${
                      role === r
                        ? 'border-indigo-500 bg-indigo-500/20 text-indigo-200'
                        : 'border-slate-700 bg-[#0D0D14] text-slate-400'
                    }`}
                  >
                    <GraduationCap className="w-3.5 h-3.5" />
                    <span className="capitalize">{r}</span>
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs text-slate-400 mb-1">Email address</label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-500 absolute left-3 top-2.5" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="alex@university.edu"
                  className="w-full pl-9 pr-3 py-2 rounded-xl bg-[#0D0D14] border border-slate-700 text-sm focus:outline-none focus:border-indigo-500"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs text-slate-400 mb-1">Password</label>
              <div className="relative">
                <KeyRound className="w-4 h-4 text-slate-500 absolute left-3 top-2.5" />
                <input
                  type={showPw ? 'text' : 'password'}
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="At least 6 characters"
                  className="w-full pl-9 pr-9 py-2 rounded-xl bg-[#0D0D14] border border-slate-700 text-sm focus:outline-none focus:border-indigo-500"
                />
                <button
                  type="button"
                  onClick={() => setShowPw((v) => !v)}
                  className="absolute right-2.5 top-2.5 text-slate-500 hover:text-slate-300"
                  aria-label="Toggle password visibility"
                >
                  {showPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={busy}
              className="w-full py-2.5 rounded-xl bg-[#4F46E5] hover:bg-[#4338CA] text-white text-sm font-semibold disabled:opacity-50 inline-flex items-center justify-center gap-2 active:scale-[0.99] transition-all"
            >
              {busy && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>{busy ? 'Creating account...' : 'Create Account'}</span>
            </button>
          </form>
        )}

        {step === 'verify-otp' && (
          <form onSubmit={handleVerifyOtp} className="space-y-3">
            <button
              type="button"
              onClick={() => {
                setStep('form');
                setError(null);
              }}
              className="inline-flex items-center gap-1 text-xs text-slate-400 hover:text-slate-200"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back</span>
            </button>

            <div>
              <label className="block text-xs text-slate-400 mb-1">
                Enter verification code
              </label>
              <input
                required
                inputMode="numeric"
                value={otpCode}
                onChange={(e) => setOtpCode(e.target.value.trim())}
                placeholder="123456"
                className="w-full px-4 py-2.5 rounded-xl bg-[#0D0D14] border border-slate-700 text-center font-mono text-lg tracking-[5px] focus:outline-none focus:border-indigo-500"
              />
            </div>

            <button
              type="submit"
              disabled={busy}
              className="w-full py-2.5 rounded-xl bg-[#4F46E5] hover:bg-[#4338CA] text-white text-sm font-semibold disabled:opacity-50 inline-flex items-center justify-center gap-2"
            >
              {busy && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>{busy ? 'Verifying...' : 'Verify & Continue'}</span>
            </button>
          </form>
        )}

        {step === 'forgot-email' && (
          <form onSubmit={handleForgotSubmit} className="space-y-3">
            <button
              type="button"
              onClick={() => {
                setStep('form');
                setError(null);
              }}
              className="inline-flex items-center gap-1 text-xs text-slate-400 hover:text-slate-200"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to sign in</span>
            </button>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Account email</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full px-3 py-2 rounded-xl bg-[#0D0D14] border border-slate-700 text-sm focus:outline-none focus:border-indigo-500"
              />
            </div>
            <button
              type="submit"
              disabled={busy}
              className="w-full py-2.5 rounded-xl bg-[#4F46E5] hover:bg-[#4338CA] text-white text-sm font-semibold disabled:opacity-50"
            >
              {busy ? 'Sending link...' : 'Send Reset Link'}
            </button>
          </form>
        )}
      </div>
    </div>
  );

  if (isPageMode) return card;

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-sm p-0 sm:p-4 animate-bc-fade">
      {card}
    </div>
  );
}
