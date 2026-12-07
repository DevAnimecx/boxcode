import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Bug,
  CheckCircle2,
  Code2,
  Cpu,
  Flame,
  Folder,
  Lock,
  Play,
  Radio,
  ShieldCheck,
  Sparkles,
  StepForward,
  Target,
  Terminal,
  Users,
  X,
  Zap,
} from 'lucide-react';
import { useBoxAuth } from '../auth/supabaseAuth';
import { AccountModal } from '../components/AccountModal';
import { AuthModal } from '../components/AuthModal';
import { HeroCodeMirror } from '../components/HeroCodeMirror';
import { MobileTabBar } from '../components/MobileTabBar';
import { LANGUAGES, LANGUAGE_LIST } from '../data/languages';
import { useEditorStore } from '../store/useEditorStore';
import { Link, navigate } from '../utils/router';

interface HeroSlide {
  id: 'c' | 'rust' | 'go' | 'python' | 'js';
  tabLabel: string;
  fileName: string;
  lines: string[];
  output: string;
  timing: string;
}

const HERO_SLIDES: HeroSlide[] = [
  {
    id: 'c',
    tabLabel: 'C',
    fileName: 'sum.c',
    lines: [
      '#include <stdio.h>',
      '',
      'int main() {',
      '  int arr[5] = {1, 3, 2, 8, 5};',
      '  int sum = 0;',
      '  for (int i = 0; i < 5; i++)',
      '    sum += arr[i];',
      '  printf("%d\\n", sum);',
      '  return 0;',
      '}',
    ],
    output: '19',
    timing: 'exit 0 · GCC',
  },
  {
    id: 'rust',
    tabLabel: 'Rust',
    fileName: 'main.rs',
    lines: [
      'fn main() {',
      '    let nums = vec![1, 3, 2, 8, 5];',
      '    let total: i32 = nums.iter().sum();',
      '    println!("{}", total);',
      '}',
    ],
    output: '19',
    timing: 'exit 0 · rustc 1.85',
  },
  {
    id: 'go',
    tabLabel: 'Go',
    fileName: 'main.go',
    lines: [
      'package main',
      'import "fmt"',
      '',
      'func main() {',
      '    nums := []int{1, 3, 2, 8, 5}',
      '    sum := 0',
      '    for _, n := range nums { sum += n }',
      '    fmt.Println(sum)',
      '}',
    ],
    output: '19',
    timing: 'exit 0 · Go 1.24',
  },
  {
    id: 'python',
    tabLabel: 'Python',
    fileName: 'binary_search.py',
    lines: [
      'def search(nums, target):',
      '    lo, hi = 0, len(nums) - 1',
      '    while lo <= hi:',
      '        mid = (lo + hi) // 2',
      '        if nums[mid] == target: return mid',
      '        if nums[mid] < target: lo = mid + 1',
      '        else: hi = mid - 1',
      '    return -1',
      '',
      'print(search([2, 5, 8, 12, 16, 23], 16))',
    ],
    output: '4',
    timing: 'exit 0 · Python 3',
  },
  {
    id: 'js',
    tabLabel: 'JS',
    fileName: 'fib_dp.js',
    lines: [
      'const fib = (n) => {',
      '  let [a, b] = [0, 1];',
      '  for (let i = 0; i < n; i++) [a, b] = [b, a + b];',
      '  return a;',
      '};',
      'console.log(fib(10));',
    ],
    output: '55',
    timing: 'exit 0 · Node.js',
  },
];

const DEBUG_PREVIEW_STEPS = [
  { line: 4, i: '0', val: '1', sum: '0', note: 'Initialize loop & accumulator' },
  { line: 6, i: '1', val: '3', sum: '4', note: 'sum += arr[1] (1 + 3 = 4)' },
  { line: 6, i: '2', val: '2', sum: '6', note: 'sum += arr[2] (4 + 2 = 6)' },
  { line: 8, i: '5', val: '-', sum: '19', note: 'Loop complete -> printf("19")' },
];

interface DailyProblemPreview {
  id: string;
  orderNum?: number;
  title: string;
  difficulty: string;
  topic?: string;
}

const PWA_DISMISS_KEY = 'boxcode_pwa_dismissed';

export function LandingPage() {
  const { isLoaded, isSignedIn, displayName, avatarUrl, role, signOut } = useBoxAuth();
  const tabs = useEditorStore((s) => s.tabs);

  // Loops 2x max (6 steps x 2s = 12s), then settles static on C
  const [loopStep, setLoopStep] = useState(0);
  const [heroStopped, setHeroStopped] = useState(false);
  const [slideIdx, setSlideIdx] = useState(0);
  const [visibleLines, setVisibleLines] = useState(1);
  const [showOutput, setShowOutput] = useState(false);
  const [liveOutput, setLiveOutput] = useState<{ text: string; meta: string } | null>(null);
  const [runningHero, setRunningHero] = useState(false);

  // Interactive step-debugger showcase
  const [debugStepIdx, setDebugStepIdx] = useState(1);
  const [dailyProblem, setDailyProblem] = useState<DailyProblemPreview | null>(null);

  const [showAuth, setShowAuth] = useState(false);
  const [showAccount, setShowAccount] = useState(false);
  const [weeklyCount, setWeeklyCount] = useState<number>(12437);
  const [returningToast, setReturningToast] = useState<string | null>(null);
  const [installPrompt, setInstallPrompt] = useState<
    (Event & { prompt: () => Promise<void> }) | null
  >(null);
  const [showPwaSheet, setShowPwaSheet] = useState(false);

  useEffect(() => {
    fetch('/api/stats/weekly')
      .then((r) => r.json())
      .then((d) => {
        if (typeof d.weeklyStudents === 'number') setWeeklyCount(d.weeklyStudents);
      })
      .catch(() => {});

    fetch('/api/practice')
      .then((r) => r.json())
      .then((d) => {
        const list = Array.isArray(d?.problems) ? d.problems : [];
        const daily = list.find((p: { isDaily?: boolean }) => Boolean(p.isDaily)) || list[0];
        if (daily) setDailyProblem(daily);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    try {
      const raw = localStorage.getItem('boxcode_state_v1');
      if (raw && tabs.length > 0) {
        const firstLang = LANGUAGES[tabs[0].language]?.shortLabel || tabs[0].language;
        setReturningToast(
          `Welcome back — your last session (${firstLang}, ${tabs.length} ${tabs.length === 1 ? 'tab' : 'tabs'}) is ready.`
        );
        const t = window.setTimeout(() => setReturningToast(null), 3500);
        return () => window.clearTimeout(t);
      }
    } catch {
      // ignore
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const slideTotal = HERO_SLIDES[slideIdx].lines.length;
    if (heroStopped) {
      setVisibleLines(slideTotal);
      setShowOutput(true);
      return;
    }
    setShowOutput(false);
    setVisibleLines(1);
    const typeInterval = window.setInterval(() => {
      setVisibleLines((n) => Math.min(slideTotal, n + 1));
    }, Math.max(85, Math.floor(900 / slideTotal)));
    const outTimer = window.setTimeout(() => setShowOutput(true), 1000);
    const nextTimer = window.setTimeout(() => {
      if (loopStep >= 5) {
        setHeroStopped(true);
        setSlideIdx(0);
        setVisibleLines(HERO_SLIDES[0].lines.length);
        setShowOutput(true);
      } else {
        const nextStep = loopStep + 1;
        setLoopStep(nextStep);
        setSlideIdx(nextStep % HERO_SLIDES.length);
      }
    }, 2000);
    return () => {
      window.clearInterval(typeInterval);
      window.clearTimeout(outTimer);
      window.clearTimeout(nextTimer);
    };
  }, [loopStep, heroStopped, slideIdx]);

  useEffect(() => {
    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as Event & { prompt: () => Promise<void> });
    };
    window.addEventListener('beforeinstallprompt', onBeforeInstall);

    const dismissed = localStorage.getItem(PWA_DISMISS_KEY) === '1';
    const isMobile = typeof window !== 'undefined' && window.innerWidth < 768;
    let pwaTimer: number | undefined;
    if (!dismissed && isMobile) {
      pwaTimer = window.setTimeout(() => setShowPwaSheet(true), 30_000);
    }
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      if (pwaTimer) window.clearTimeout(pwaTimer);
    };
  }, []);

  const slide = HERO_SLIDES[slideIdx];
  const dbg = DEBUG_PREVIEW_STEPS[debugStepIdx];

  const handleRunHeroLive = async () => {
    setHeroStopped(true);
    setRunningHero(true);
    try {
      const res = await fetch('/api/execute', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          language: slide.id,
          code: slide.lines.join('\n'),
        }),
      });
      const data = await res.json();
      setLiveOutput({
        text: (data.stdout || data.stderr || '').trim() || '(no output)',
        meta: `exit ${data.exitCode ?? 0} · ${data.execTimeMs ?? 0}ms live`,
      });
      setShowOutput(true);
    } catch {
      setLiveOutput({ text: slide.output, meta: slide.timing });
    } finally {
      setRunningHero(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#0A0A0F] text-slate-100 relative overflow-x-hidden animate-bc-fade">
      {/* Ambient Background Glow */}
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 overflow-hidden z-0">
        <div className="absolute -top-40 -left-32 w-[520px] h-[520px] rounded-full bg-indigo-600/15 blur-[130px]" />
        <div className="absolute top-32 -right-32 w-[460px] h-[460px] rounded-full bg-emerald-500/10 blur-[130px]" />
      </div>

      {/* Top Sticky Header */}
      <header className="sticky top-0 z-30 border-b border-white/5 bg-[#0A0A0F]/80 backdrop-blur-xl">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <Link to="/" className="flex items-center gap-2.5 group">
            <span className="w-8 h-8 rounded-xl bg-gradient-to-br from-indigo-500 to-indigo-600 flex items-center justify-center text-white shadow-[0_0_20px_rgba(79,70,229,0.45)] group-hover:scale-105 transition-transform">
              <Terminal className="w-4 h-4" />
            </span>
            <span className="font-bold text-base sm:text-lg tracking-[2px] uppercase text-white">
              BOX CODE
            </span>
            <span className="hidden md:inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/10 border border-emerald-500/25 text-[10px] font-medium text-emerald-300">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
              15 Languages
            </span>
          </Link>

          <nav className="hidden md:flex items-center gap-1 text-xs font-medium text-slate-300">
            <Link
              to="/editor"
              className="px-3 py-1.5 rounded-lg hover:bg-white/5 hover:text-white transition-colors"
            >
              Compiler
            </Link>
            <Link
              to="/practice"
              className="px-3 py-1.5 rounded-lg hover:bg-white/5 hover:text-white transition-colors"
            >
              Practice
            </Link>
            <Link
              to="/workspace"
              className="px-3 py-1.5 rounded-lg hover:bg-white/5 hover:text-white transition-colors"
            >
              Workspace
            </Link>
            <Link
              to="/room"
              className="px-3 py-1.5 rounded-lg hover:bg-white/5 hover:text-white transition-colors"
            >
              Teacher Room
            </Link>
          </nav>

          <div className="flex items-center gap-2.5 text-xs">
            {!isLoaded ? (
              <span className="text-slate-500">Syncing...</span>
            ) : isSignedIn ? (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowAccount(true)}
                  className="inline-flex items-center gap-1.5 pl-1.5 pr-3 py-1 rounded-full border border-slate-800 hover:border-indigo-500/50 bg-[#14141F] text-slate-200 transition-colors"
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
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                  <span className="max-w-[120px] truncate">{displayName}</span>
                  {role ? <span className="hidden sm:inline text-[10px] text-slate-400 uppercase">· {role}</span> : null}
                </button>
                <button
                  type="button"
                  onClick={() => signOut()}
                  className="px-2.5 py-1 rounded-lg border border-slate-700 hover:bg-slate-800 text-slate-300"
                >
                  Sign out
                </button>
              </div>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => setShowAuth(true)}
                  className="px-3 py-1.5 rounded-lg border border-slate-800 bg-[#14141F] hover:border-slate-700 text-slate-200 font-medium transition-colors"
                >
                  Sign In
                </button>
                <button
                  type="button"
                  onClick={() => navigate('/editor')}
                  className="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#4F46E5] hover:bg-[#4338CA] text-white font-semibold shadow-[0_0_20px_rgba(79,70,229,0.35)] transition-all"
                >
                  <span>Open IDE</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Mobile App Hub Cards (2x2 Native Dashboard Grid on Mobile) */}
      <section className="md:hidden relative z-10 px-4 pt-4">
        <div className="grid grid-cols-2 gap-2.5">
          <Link
            to="/editor"
            className="rounded-2xl border border-indigo-500/25 bg-gradient-to-br from-indigo-500/15 via-[#141420] to-[#12121A] p-3.5 flex flex-col gap-2 active:scale-[0.98] transition-transform shadow-sm"
          >
            <div className="flex items-center justify-between">
              <span className="w-8 h-8 rounded-xl bg-indigo-500/25 text-indigo-300 flex items-center justify-center">
                <Code2 className="w-4 h-4" />
              </span>
              <span className="text-[10px] font-mono px-1.5 py-0.5 rounded-full bg-indigo-500/20 text-indigo-300">
                15 Langs
              </span>
            </div>
            <div>
              <div className="text-xs font-bold text-white">Compiler IDE</div>
              <div className="text-[11px] text-slate-400">Run &amp; step-debug</div>
            </div>
          </Link>

          <Link
            to="/practice"
            className="rounded-2xl border border-emerald-500/25 bg-gradient-to-br from-emerald-500/15 via-[#141420] to-[#12121A] p-3.5 flex flex-col gap-2 active:scale-[0.98] transition-transform shadow-sm"
          >
            <div className="flex items-center justify-between">
              <span className="w-8 h-8 rounded-xl bg-emerald-500/25 text-emerald-300 flex items-center justify-center">
                <BookOpen className="w-4 h-4" />
              </span>
              <span className="text-[10px] font-mono px-1.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300">
                508 DSA
              </span>
            </div>
            <div>
              <div className="text-xs font-bold text-white">Practice</div>
              <div className="text-[11px] text-slate-400">L1–L4 interview prep</div>
            </div>
          </Link>

          <Link
            to="/workspace"
            className="rounded-2xl border border-amber-500/25 bg-gradient-to-br from-amber-500/15 via-[#141420] to-[#12121A] p-3.5 flex flex-col gap-2 active:scale-[0.98] transition-transform shadow-sm"
          >
            <div className="flex items-center justify-between">
              <span className="w-8 h-8 rounded-xl bg-amber-500/25 text-amber-300 flex items-center justify-center">
                <Lock className="w-4 h-4" />
              </span>
              <span className="text-[10px] font-mono px-1.5 py-0.5 rounded-full bg-amber-500/20 text-amber-300">
                1-PIN
              </span>
            </div>
            <div>
              <div className="text-xs font-bold text-white">Vault</div>
              <div className="text-[11px] text-slate-400">Encrypted local files</div>
            </div>
          </Link>

          <Link
            to="/room"
            className="rounded-2xl border border-violet-500/25 bg-gradient-to-br from-violet-500/15 via-[#141420] to-[#12121A] p-3.5 flex flex-col gap-2 active:scale-[0.98] transition-transform shadow-sm"
          >
            <div className="flex items-center justify-between">
              <span className="w-8 h-8 rounded-xl bg-violet-500/25 text-violet-300 flex items-center justify-center">
                <Users className="w-4 h-4" />
              </span>
              <span className="text-[10px] font-mono px-1.5 py-0.5 rounded-full bg-violet-500/20 text-violet-300">
                Live
              </span>
            </div>
            <div>
              <div className="text-xs font-bold text-white">Lab Rooms</div>
              <div className="text-[11px] text-slate-400">6-char classroom sync</div>
            </div>
          </Link>
        </div>
      </section>

      {/* Returning Session Toast */}
      {returningToast && (
        <div className="relative z-20 max-w-6xl w-full mx-auto px-4 sm:px-6 pt-3">
          <div className="px-4 py-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-200 text-xs flex items-center justify-between gap-2">
            <span className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>{returningToast}</span>
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => navigate('/editor')}
                className="px-2.5 py-1 rounded-md bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-200 font-semibold"
              >
                Resume
              </button>
              <button
                type="button"
                onClick={() => setReturningToast(null)}
                className="p-0.5 hover:opacity-80"
                aria-label="Dismiss welcome toast"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Content */}
      <main className="relative z-10 flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-8 sm:py-14 space-y-16">
        {/* HERO: 2-Column Split */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center">
          {/* Left Copy & CTAs */}
          <div className="lg:col-span-6 space-y-6">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-indigo-500/10 border border-indigo-500/25 text-xs font-medium text-indigo-300">
              <Sparkles className="w-3.5 h-3.5 text-indigo-400" />
              <span>508 Practice Problems · Step Debugger · Local Vault</span>
            </div>

            <h1 className="text-3xl sm:text-5xl font-extrabold tracking-tight leading-[1.1] text-white">
              Write, debug &amp; master code{' '}
              <span className="bg-gradient-to-r from-indigo-400 via-sky-300 to-emerald-400 bg-clip-text text-transparent">
                in seconds.
              </span>
            </h1>

            <p className="text-sm sm:text-base text-slate-400 leading-relaxed max-w-xl">
              Zero setup, zero bloated popups. Run 15 languages (including Rust, Go, C++, Python,
              Java &amp; SQL), inspect variables line by line, solve 508 curated interview problems,
              and lock files in your Supabase-bound 1-PIN Workspace.
            </p>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
              <button
                type="button"
                onClick={() => navigate('/editor')}
                className="px-6 py-3.5 rounded-xl bg-gradient-to-r from-[#4F46E5] to-[#6366F1] hover:from-[#4338CA] hover:to-[#4F46E5] text-white font-semibold text-sm flex items-center justify-center gap-2 shadow-[0_10px_30px_rgba(79,70,229,0.35)] active:scale-[0.99] transition-all"
              >
                <Play className="w-4 h-4 fill-current" />
                <span>{isLoaded && isSignedIn ? 'Continue Coding' : 'Start Coding Free'}</span>
              </button>

              <Link
                to="/practice"
                className="px-5 py-3.5 rounded-xl border border-slate-800 bg-[#13131E] hover:border-emerald-500/50 hover:bg-emerald-500/5 text-slate-200 font-semibold text-sm flex items-center justify-center gap-2 transition-all"
              >
                <Target className="w-4 h-4 text-emerald-400" />
                <span>Practice 508 Problems</span>
              </Link>
            </div>

            {/* Live Social Proof & Stats Strip */}
            <div className="grid grid-cols-3 gap-3 pt-2 border-t border-white/5 max-w-md">
              <div>
                <div className="text-lg sm:text-xl font-bold font-mono text-white">
                  {weeklyCount.toLocaleString()}
                </div>
                <div className="text-[11px] text-slate-400">Coded this week</div>
              </div>
              <div>
                <div className="text-lg sm:text-xl font-bold font-mono text-emerald-400">508</div>
                <div className="text-[11px] text-slate-400">Curated problems</div>
              </div>
              <div>
                <div className="text-lg sm:text-xl font-bold font-mono text-amber-400">1 : 1</div>
                <div className="text-[11px] text-slate-400">Account vault PIN</div>
              </div>
            </div>
          </div>

          {/* Right Interactive CodeMirror Sandbox */}
          <div className="lg:col-span-6 space-y-3">
            <div className="rounded-2xl border border-slate-800/90 bg-[#12121C] overflow-hidden shadow-[0_24px_80px_rgba(0,0,0,0.6)]">
              <div className="px-3 sm:px-3.5 py-2.5 border-b border-white/5 bg-[#161624] flex items-center justify-between gap-2">
                <div className="flex items-center gap-1 overflow-x-auto no-scrollbar min-w-0">
                  <div className="hidden sm:flex items-center gap-1.5 mr-2 shrink-0">
                    <span className="w-2.5 h-2.5 rounded-full bg-rose-500/75" />
                    <span className="w-2.5 h-2.5 rounded-full bg-amber-500/75" />
                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-500/75" />
                  </div>
                  {HERO_SLIDES.map((s, idx) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => {
                        setHeroStopped(true);
                        setSlideIdx(idx);
                        setLiveOutput(null);
                        setShowOutput(true);
                      }}
                      className={`px-2 sm:px-2.5 py-1 rounded-md font-mono text-xs shrink-0 transition-colors ${
                        idx === slideIdx
                          ? 'bg-[#4F46E5] text-white font-semibold'
                          : 'text-slate-400 hover:text-slate-200 hover:bg-white/5'
                      }`}
                    >
                      {s.tabLabel}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  disabled={runningHero}
                  onClick={handleRunHeroLive}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-emerald-300 text-[11px] font-semibold shrink-0 transition-colors disabled:opacity-50"
                >
                  <Play className="w-3 h-3 fill-current" />
                  <span>{runningHero ? 'Run...' : 'Run Live'}</span>
                </button>
              </div>

              <HeroCodeMirror
                language={slide.id}
                code={
                  heroStopped
                    ? slide.lines.join('\n')
                    : slide.lines.slice(0, visibleLines).join('\n')
                }
              />

              <div className="px-4 py-3 border-t border-white/5 bg-[#0D0D14] flex items-center justify-between gap-3 font-mono text-xs min-h-[54px]">
                {showOutput ? (
                  <div className="flex items-center gap-2.5">
                    <span className="text-slate-500">&gt;</span>
                    <span className="text-sm font-bold text-white">
                      {liveOutput ? liveOutput.text : slide.output}
                    </span>
                    <span className="text-[11px] text-emerald-400">
                      ({liveOutput ? liveOutput.meta : slide.timing})
                    </span>
                  </div>
                ) : (
                  <div className="text-[11px] text-slate-500">Compiling &amp; executing...</div>
                )}

                <Link
                  to={`/editor/${slide.id}`}
                  className="text-[11px] text-indigo-400 hover:text-indigo-300 font-sans font-medium shrink-0"
                >
                  Open {slide.fileName} →
                </Link>
              </div>
            </div>

            {/* Live Daily Challenge Strip */}
            {dailyProblem && (
              <Link
                to={`/practice/${dailyProblem.id}`}
                className="flex items-center justify-between gap-3 px-4 py-3 rounded-xl border border-emerald-500/25 bg-emerald-500/5 hover:bg-emerald-500/10 transition-colors"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="w-7 h-7 rounded-lg bg-emerald-500/20 text-emerald-400 flex items-center justify-center shrink-0">
                    <Flame className="w-4 h-4" />
                  </span>
                  <div className="min-w-0">
                    <div className="text-[10px] font-mono uppercase tracking-wider text-emerald-400">
                      Today&apos;s Daily Challenge{' '}
                      {dailyProblem.orderNum ? `· #${dailyProblem.orderNum}` : ''}
                      {dailyProblem.topic ? ` · ${dailyProblem.topic}` : ''}
                    </div>
                    <div className="text-xs font-semibold text-white truncate">
                      {dailyProblem.title}
                    </div>
                  </div>
                </div>
                <span className="text-xs font-semibold text-emerald-300 shrink-0 inline-flex items-center gap-1">
                  Solve <ArrowRight className="w-3.5 h-3.5" />
                </span>
              </Link>
            )}
          </div>
        </section>

        {/* THREE WORLDS BENTO */}
        <section className="space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
            <div>
              <h2 className="text-xl sm:text-2xl font-bold text-white">
                Three focused workspaces. One fluid flow.
              </h2>
              <p className="text-xs sm:text-sm text-slate-400 mt-1">
                Switch effortlessly between rapid coding, interview practice, and your private device
                vault.
              </p>
            </div>
            <Link
              to="/templates"
              className="text-xs text-indigo-400 hover:text-indigo-300 font-medium inline-flex items-center gap-1"
            >
              <span>Explore starter templates</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <Link
              to="/editor"
              className="group rounded-2xl border border-slate-800/80 bg-[#12121C] hover:border-indigo-500/60 p-5 flex flex-col justify-between gap-5 transition-all hover:-translate-y-0.5"
            >
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <div className="w-10 h-10 rounded-xl bg-indigo-500/15 border border-indigo-500/25 text-indigo-400 flex items-center justify-center">
                    <Code2 className="w-5 h-5" />
                  </div>
                  <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded-full bg-indigo-500/10 text-indigo-300 border border-indigo-500/20">
                    IDE
                  </span>
                </div>
                <div>
                  <h3 className="text-base font-bold text-white">Multi-Tab Compiler</h3>
                  <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                    Up to 10 tabs, mobile symbol bar, Big-O estimator, deterministic step debugger,
                    and instant `/s/` share links.
                  </p>
                </div>
              </div>
              <div className="flex items-center justify-between text-xs font-semibold text-indigo-400">
                <span>Launch Compiler</span>
                <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
              </div>
            </Link>

            <Link
              to="/practice"
              className="group rounded-2xl border border-slate-800/80 bg-[#12121C] hover:border-emerald-500/60 p-5 flex flex-col justify-between gap-5 transition-all hover:-translate-y-0.5"
            >
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <div className="w-10 h-10 rounded-xl bg-emerald-500/15 border border-emerald-500/25 text-emerald-400 flex items-center justify-center">
                    <BookOpen className="w-5 h-5" />
                  </div>
                  <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-300 border border-emerald-500/20">
                    508 Problems
                  </span>
                </div>
                <div>
                  <h3 className="text-base font-bold text-white">Box Code Practice</h3>
                  <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                    Four structured difficulty tiers (L1–L4), Daily Challenge, custom test cases, and
                    instant multi-language grading.
                  </p>
                </div>
              </div>
              <div className="flex items-center justify-between text-xs font-semibold text-emerald-400">
                <span>Browse Problems</span>
                <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
              </div>
            </Link>

            <Link
              to="/workspace"
              className="group rounded-2xl border border-slate-800/80 bg-[#12121C] hover:border-amber-500/60 p-5 flex flex-col justify-between gap-5 transition-all hover:-translate-y-0.5"
            >
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-500/25 text-amber-400 flex items-center justify-center">
                    <Folder className="w-5 h-5" />
                  </div>
                  <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded-full bg-amber-500/10 text-amber-300 border border-amber-500/20">
                    1 Account · 1 PIN
                  </span>
                </div>
                <div>
                  <h3 className="text-base font-bold text-white">Local OPFS Workspace</h3>
                  <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                    Private browser-stored code folders protected by a single passcode bound to your
                    Supabase account, with ZIP &amp; folder sync.
                  </p>
                </div>
              </div>
              <div className="flex items-center justify-between text-xs font-semibold text-amber-400">
                <span>Unlock Workspace</span>
                <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
              </div>
            </Link>
          </div>
        </section>

        {/* INTERACTIVE STEP DEBUGGER PREVIEW + CAPABILITIES */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
          {/* Interactive Step-Debugger Widget */}
          <div className="lg:col-span-6 rounded-2xl border border-sky-500/20 bg-[#10101A] p-5 flex flex-col justify-between gap-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-sky-500/15 text-sky-400 flex items-center justify-center">
                  <Bug className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-white">Deterministic Step Debugger</h3>
                  <p className="text-[11px] text-slate-400">Click Step to watch live variables mutate</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDebugStepIdx((s) => (s + 1) % DEBUG_PREVIEW_STEPS.length)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/30 text-sky-300 text-xs font-semibold"
              >
                <StepForward className="w-3.5 h-3.5" />
                <span>Step ({debugStepIdx + 1}/{DEBUG_PREVIEW_STEPS.length})</span>
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 font-mono text-xs">
              <div className="rounded-xl bg-[#0B0B12] border border-white/5 p-3 space-y-1">
                {[
                  { ln: 4, txt: 'int sum = 0;' },
                  { ln: 5, txt: 'for(int i=0; i<5; i++)' },
                  { ln: 6, txt: '  sum += arr[i];' },
                  { ln: 8, txt: 'printf("%d", sum);' },
                ].map((row) => (
                  <div
                    key={row.ln}
                    className={`px-2 py-0.5 rounded flex items-center gap-2 ${
                      dbg.line === row.ln
                        ? 'bg-sky-500/20 text-sky-200 border-l-2 border-sky-400'
                        : 'text-slate-400'
                    }`}
                  >
                    <span className="text-[10px] opacity-50">{row.ln}</span>
                    <span className="truncate">{row.txt}</span>
                  </div>
                ))}
              </div>

              <div className="rounded-xl bg-[#0B0B12] border border-white/5 p-3 flex flex-col justify-between">
                <div className="space-y-1.5">
                  <div className="text-[10px] uppercase text-slate-500">Watch Variables</div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">i</span>
                    <span className="text-amber-300 font-bold">{dbg.i}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">arr[i]</span>
                    <span className="text-sky-300 font-bold">{dbg.val}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">sum</span>
                    <span className="text-emerald-400 font-bold">{dbg.sum}</span>
                  </div>
                </div>
                <div className="text-[10px] text-slate-400 pt-2 border-t border-white/5 truncate">
                  {dbg.note}
                </div>
              </div>
            </div>
          </div>

          {/* Live Rooms + One Account One Passcode */}
          <div className="lg:col-span-6 grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="rounded-2xl border border-white/5 bg-[#101018] p-5 flex flex-col justify-between gap-3">
              <div className="space-y-2.5">
                <div className="w-8 h-8 rounded-lg bg-violet-500/15 text-violet-400 flex items-center justify-center">
                  <Users className="w-4 h-4" />
                </div>
                <h3 className="text-sm font-bold text-white">Live Teacher &amp; Lab Rooms</h3>
                <p className="text-xs text-slate-400 leading-relaxed">
                  Launch a live classroom room with WebSocket code broadcast, join codes, and
                  snapshot forking for instant lab collaboration.
                </p>
              </div>
              <Link to="/room" className="text-xs font-semibold text-violet-400 hover:underline">
                Open Classroom Rooms →
              </Link>
            </div>

            <div className="rounded-2xl border border-white/5 bg-[#101018] p-5 flex flex-col justify-between gap-3">
              <div className="space-y-2.5">
                <div className="w-8 h-8 rounded-lg bg-amber-500/15 text-amber-400 flex items-center justify-center">
                  <Lock className="w-4 h-4" />
                </div>
                <h3 className="text-sm font-bold text-white">One Account, One Passcode</h3>
                <p className="text-xs text-slate-400 leading-relaxed">
                  Verified Supabase authentication bound 1:1 to a zero-knowledge SHA-256 Workspace PIN
                  and account-isolated browser OPFS storage.
                </p>
              </div>
              <Link to="/workspace" className="text-xs font-semibold text-amber-400 hover:underline">
                Open Protected Vault →
              </Link>
            </div>
          </div>
        </section>

        {/* SUPPORTED LANGUAGES PILLS */}
        <section className="rounded-2xl border border-white/5 bg-[#101018] p-5 sm:p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-200">
              <Cpu className="w-4 h-4 text-indigo-400" />
              <span>Pick a language and start running immediately</span>
            </div>
            <span className="text-[11px] text-slate-400 flex items-center gap-1">
              <Zap className="w-3.5 h-3.5 text-amber-400" />
              Instant execution sandbox
            </span>
          </div>
          <div className="flex flex-wrap gap-2">
            {LANGUAGE_LIST.map((lang) => (
              <Link
                key={lang.id}
                to={`/editor/${lang.id}`}
                className="px-3 py-1.5 rounded-lg border border-slate-800 bg-[#151522] hover:border-indigo-500/50 hover:bg-indigo-500/10 text-xs font-mono text-slate-200 transition-colors"
              >
                {lang.label}
              </Link>
            ))}
          </div>
        </section>
      </main>

      {/* Clean Footer */}
      <footer className="relative z-10 border-t border-white/5 bg-[#0A0A0F] pb-20 md:pb-0">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-400">
          <div className="flex items-center gap-2">
            <span className="font-semibold text-slate-200">Box Code</span>
            <span>&middot;</span>
            <span>Fast, distraction-free coding for students &amp; labs</span>
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <Link to="/editor" className="hover:text-white transition-colors">
              Compiler
            </Link>
            <Link to="/practice" className="hover:text-white transition-colors">
              Practice
            </Link>
            <Link to="/workspace" className="hover:text-white transition-colors">
              Workspace
            </Link>
            <Link to="/room" className="hover:text-white transition-colors">
              Teacher Room
            </Link>
            <Link to="/privacy" className="hover:text-white transition-colors">
              Privacy
            </Link>
            <Link to="/about" className="hover:text-white transition-colors">
              About
            </Link>
            <Link to="/status" className="inline-flex items-center gap-1 hover:text-white transition-colors">
              <Radio className="w-3 h-3 text-emerald-400" />
              <span>Status</span>
            </Link>
          </div>
        </div>
      </footer>

      {/* 30s Mobile PWA Install Bottom Sheet */}
      {showPwaSheet && (
        <div className="fixed bottom-20 left-3 right-3 z-40 rounded-2xl bg-[#181825] border border-indigo-500/40 p-3.5 shadow-2xl flex items-center justify-between gap-3 sm:hidden animate-bc-slide-up">
          <div className="text-xs">
            <div className="font-semibold text-white">Install Box Code</div>
            <div className="text-slate-400">Run offline &amp; keep your local Workspace</div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={async () => {
                if (installPrompt) {
                  await installPrompt.prompt();
                }
                localStorage.setItem(PWA_DISMISS_KEY, '1');
                setShowPwaSheet(false);
              }}
              className="px-3 py-1.5 rounded-lg bg-[#4F46E5] text-white text-xs font-semibold"
            >
              Install →
            </button>
            <button
              type="button"
              onClick={() => {
                localStorage.setItem(PWA_DISMISS_KEY, '1');
                setShowPwaSheet(false);
              }}
              className="p-1 text-slate-400"
              aria-label="Dismiss install prompt"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {showAuth && <AuthModal onClose={() => setShowAuth(false)} />}
      {showAccount && <AccountModal onClose={() => setShowAccount(false)} />}
      <MobileTabBar active="home" />
    </div>
  );
}
