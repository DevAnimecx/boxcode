import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Award,
  BookOpen,
  Building2,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Code2,
  Compass,
  ExternalLink,
  Flame,
  Folder,
  HelpCircle,
  Layers,
  Lightbulb,
  MessageSquare,
  Play,
  Plus,
  Search,
  Share2,
  ShieldAlert,
  SlidersHorizontal,
  Sparkles,
  Timer,
  X,
  Zap,
} from 'lucide-react';
import { AuthModal } from '../components/AuthModal';
import { CodeEditor, type CodeEditorHandle } from '../components/CodeEditor';
import { MobileTabBar } from '../components/MobileTabBar';
import { SymbolBar } from '../components/SymbolBar';
import { WorkspacePickerModal } from '../components/WorkspacePickerModal';
import { WorldSwitcher } from '../components/WorldSwitcher';
import { LANGUAGES, type LanguageId } from '../data/languages';
import { useAuthStore } from '../store/useAuthStore';
import { useEditorStore } from '../store/useEditorStore';
import { estimateCodeComplexity } from '../utils/complexityEstimator';
import { Link, navigate } from '../utils/router';

interface PracticeSummary {
  id: string;
  orderNum: number;
  title: string;
  language: string;
  difficulty: 'easy' | 'medium' | 'hard';
  level: 'L1' | 'L2' | 'L3' | 'L4';
  levelName: string;
  topic: string;
  pattern: string;
  companies: string[];
  frequency: string;
  tags: string[];
  totalTestCases: number;
  isDaily: boolean;
  isPublic: boolean;
  solved: boolean;
  gaveUp: boolean;
  timeSpentSec: number | null;
  attempts: number;
}

interface PracticeDetail {
  id: string;
  orderNum: number;
  title: string;
  description: string;
  language: string;
  difficulty: 'easy' | 'medium' | 'hard';
  level: 'L1' | 'L2' | 'L3' | 'L4';
  levelName: string;
  topic: string;
  pattern: string;
  companies: string[];
  frequency: string;
  constraints: string[];
  examples: Array<{ input: string; output: string; explanation?: string }>;
  starter: string;
  starterCodeMap: Record<string, string>;
  visibleTestCases: Array<{ stdin: string; expected_stdout: string }>;
  hiddenCount: number;
  totalTestCases: number;
  hints: string[];
  solutionApproach: string;
  complexity: {
    optimal_time?: string;
    optimal_space?: string;
    brute_time?: string;
    brute_space?: string;
  };
  interviewTips: string[];
  tags: string[];
  timeLimit: number;
  memoryLimit: number;
  isDaily: boolean;
  solution: string | null;
  session: {
    startedAt: number;
    solvedAt: number | null;
    attempts: number;
    timeSpentSec: number;
    gaveUp: boolean;
  } | null;
}

interface SubmitResult {
  allPassed: boolean;
  passedCount: number;
  totalCount: number;
  attempts: number;
  timeSpentSec: number;
  solution?: string | null;
  results: Array<{
    test: number;
    hidden: boolean;
    passed: boolean;
    stdin?: string;
    stdout?: string;
    expected?: string;
    stderr?: string;
    time_ms: number;
  }>;
}

const LEVEL_COLORS: Record<string, string> = {
  L1: 'text-emerald-400 bg-emerald-500/10 border-emerald-500/25',
  L2: 'text-sky-400 bg-sky-500/10 border-sky-500/25',
  L3: 'text-amber-400 bg-amber-500/10 border-amber-500/25',
  L4: 'text-rose-400 bg-rose-500/10 border-rose-500/25',
};

const LEVEL_TARGETS_SEC: Record<string, number> = {
  L1: 10 * 60,
  L2: 20 * 60,
  L3: 45 * 60,
  L4: 90 * 60,
};

const PLAYGROUND_LANGS: Array<{ id: LanguageId; label: string }> = [
  { id: 'python', label: 'Python' },
  { id: 'rust', label: 'Rust' },
  { id: 'go', label: 'Go' },
  { id: 'c', label: 'C' },
  { id: 'cpp', label: 'C++' },
  { id: 'java', label: 'Java' },
  { id: 'js', label: 'JavaScript' },
  { id: 'ts', label: 'TypeScript' },
  { id: 'ruby', label: 'Ruby' },
  { id: 'php', label: 'PHP' },
];

const PAGE_SIZE = 30;

function formatTimer(sec: number) {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function PracticePage({ problemId }: { problemId?: string }) {
  const { user, authHeaders } = useAuthStore();
  const { loadPracticeProblem } = useEditorStore();
  const [showAuth, setShowAuth] = useState(false);

  // List view state
  const [problems, setProblems] = useState<PracticeSummary[]>([]);
  const [streak, setStreak] = useState(0);
  const [loadingList, setLoadingList] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [levelFilter, setLevelFilter] = useState<'ALL' | 'L1' | 'L2' | 'L3' | 'L4'>('ALL');
  const [topicFilter, setTopicFilter] = useState<string>('ALL');
  const [companyFilter, setCompanyFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'SOLVED' | 'UNSOLVED'>('ALL');
  const [page, setPage] = useState(1);
  const [copiedShare, setCopiedShare] = useState(false);
  const [showCreateModal, setShowCreateModal] = useState(false);

  // Detail view state
  const [detail, setDetail] = useState<PracticeDetail | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [selectedLang, setSelectedLang] = useState<LanguageId>('python');
  const [codeByLang, setCodeByLang] = useState<Record<string, string>>({});
  const [hintsShown, setHintsShown] = useState(0);
  const [showApproach, setShowApproach] = useState(false);
  const [leftTab, setLeftTab] = useState<'desc' | 'stuck' | 'compare' | 'interview'>('desc');
  const [submitting, setSubmitting] = useState(false);
  const [submitRes, setSubmitRes] = useState<SubmitResult | null>(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [elapsedSec, setElapsedSec] = useState(0);
  const [pressureMode, setPressureMode] = useState(true);

  // Edge case & mini replay state
  const [edgeInput, setEdgeInput] = useState('');
  const [edgeOut, setEdgeOut] = useState<{ stdout: string; stderr: string; exitCode: number } | null>(null);
  const [runningEdge, setRunningEdge] = useState(false);
  const [traceSteps, setTraceSteps] = useState<Array<{ line: number; stdout?: string; vars: string }>>([]);
  const [traceIdx, setTraceIdx] = useState(0);
  const [runningTrace, setRunningTrace] = useState(false);
  const [revealedFollowups, setRevealedFollowups] = useState<number[]>([]);
  const [showSaveWs, setShowSaveWs] = useState(false);
  const [savedWsToast, setSavedWsToast] = useState(false);
  const [mobilePane, setMobilePane] = useState<'problem' | 'code' | 'tests'>('problem');
  const [showMobileFilters, setShowMobileFilters] = useState(false);
  const practiceEditorRef = useRef<CodeEditorHandle>(null);

  // Teacher create problem form
  const [newTitle, setNewTitle] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [newLang, setNewLang] = useState('python');
  const [newDiff, setNewDiff] = useState<'easy' | 'medium' | 'hard'>('easy');
  const [newStarter, setNewStarter] = useState('');
  const [newStdin, setNewStdin] = useState('');
  const [newExpected, setNewExpected] = useState('');

  const loadList = async () => {
    setLoadingList(true);
    try {
      const res = await fetch('/api/practice', { headers: authHeaders(), credentials: 'include' });
      const data = await res.json();
      setProblems(data.problems || []);
      setStreak(data.streak || 0);
    } catch {
      // ignore
    } finally {
      setLoadingList(false);
    }
  };

  useEffect(() => {
    loadList();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

  useEffect(() => {
    setPage(1);
  }, [searchQuery, levelFilter, topicFilter, companyFilter, statusFilter]);

  useEffect(() => {
    if (!problemId) {
      setDetail(null);
      return;
    }
    let cancelled = false;
    setLoadingDetail(true);
    setSubmitRes(null);
    setErrorMsg('');
    setHintsShown(0);
    setShowApproach(false);
    setLeftTab('desc');
    setEdgeOut(null);
    setTraceSteps([]);
    setRevealedFollowups([]);

    fetch(`/api/practice/${encodeURIComponent(problemId)}`, {
      headers: authHeaders(),
      credentials: 'include',
    })
      .then((r) => r.json())
      .then((data: PracticeDetail & { error?: string }) => {
        if (cancelled || data.error) return;
        setDetail(data);
        const initLang = (data.language as LanguageId) || 'python';
        setSelectedLang(initLang);
        const starters: Record<string, string> = {
          python: data.starterCodeMap?.python || data.starter || '',
          rust: data.starterCodeMap?.rust || LANGUAGES.rust.starterCode,
          go: data.starterCodeMap?.go || LANGUAGES.go.starterCode,
          c: data.starterCodeMap?.c || LANGUAGES.c.starterCode,
          js: data.starterCodeMap?.js || LANGUAGES.js.starterCode,
          ts: data.starterCodeMap?.ts || LANGUAGES.ts.starterCode,
          cpp: data.starterCodeMap?.cpp || LANGUAGES.cpp.starterCode,
          java: data.starterCodeMap?.java || LANGUAGES.java.starterCode,
          ruby: data.starterCodeMap?.ruby || LANGUAGES.ruby.starterCode,
          php: data.starterCodeMap?.php || LANGUAGES.php.starterCode,
        };
        setCodeByLang(starters);
        setEdgeInput(data.visibleTestCases?.[0]?.stdin || '');
        if (data.session?.startedAt && !data.session.solvedAt) {
          setElapsedSec(Math.max(0, Math.floor((Date.now() - data.session.startedAt) / 1000)));
        } else {
          setElapsedSec(data.session?.timeSpentSec || 0);
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingDetail(false);
      });

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [problemId, user?.id]);

  useEffect(() => {
    if (!problemId || !user) return;
    fetch(`/api/practice/${encodeURIComponent(problemId)}/start`, {
      method: 'POST',
      headers: authHeaders(),
      credentials: 'include',
    }).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [problemId, user?.id]);

  useEffect(() => {
    if (!detail || detail.session?.solvedAt || detail.session?.gaveUp || submitRes?.allPassed) return;
    const t = setInterval(() => setElapsedSec((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [detail, submitRes?.allPassed]);

  const activeCode = codeByLang[selectedLang] ?? '';
  const setActiveCode = (val: string) =>
    setCodeByLang((prev) => ({ ...prev, [selectedLang]: val }));

  const complexityEstimate = useMemo(() => {
    if (!detail) return null;
    return estimateCodeComplexity(activeCode, selectedLang, detail.complexity?.optimal_time);
  }, [activeCode, selectedLang, detail]);

  const topics = useMemo(() => {
    const s = new Set<string>();
    problems.forEach((p) => p.topic && s.add(p.topic));
    return Array.from(s).sort();
  }, [problems]);

  const companies = useMemo(() => {
    const s = new Set<string>();
    problems.forEach((p) => p.companies?.forEach((c) => s.add(c)));
    return Array.from(s).sort();
  }, [problems]);

  const filteredProblems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return problems.filter((p) => {
      if (levelFilter !== 'ALL' && p.level !== levelFilter) return false;
      if (topicFilter !== 'ALL' && p.topic !== topicFilter) return false;
      if (companyFilter !== 'ALL' && !p.companies.includes(companyFilter)) return false;
      if (statusFilter === 'SOLVED' && !p.solved) return false;
      if (statusFilter === 'UNSOLVED' && p.solved) return false;
      if (q) {
        const hay = `#${p.orderNum} ${p.title} ${p.pattern} ${p.topic} ${p.companies.join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [problems, levelFilter, topicFilter, companyFilter, statusFilter, searchQuery]);

  const totalPages = Math.max(1, Math.ceil(filteredProblems.length / PAGE_SIZE));
  const pageItems = filteredProblems.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const dailyProblem = useMemo(() => problems.find((p) => p.isDaily), [problems]);
  const solvedCount = useMemo(() => problems.filter((p) => p.solved).length, [problems]);

  const levelBreakdown = useMemo(() => {
    return (['L1', 'L2', 'L3', 'L4'] as const).map((lvl) => {
      const list = problems.filter((p) => p.level === lvl);
      const done = list.filter((p) => p.solved).length;
      return { lvl, total: list.length, done };
    });
  }, [problems]);

  const handleSubmit = async () => {
    if (!detail) return;
    if (!user) {
      setShowAuth(true);
      return;
    }
    setSubmitting(true);
    setErrorMsg('');
    try {
      const res = await fetch(`/api/practice/${encodeURIComponent(detail.id)}/submit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders() },
        credentials: 'include',
        body: JSON.stringify({ code: activeCode, language: selectedLang }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || 'Submission failed');
        return;
      }
      setSubmitRes(data);
      setMobilePane('tests');
      if (data.allPassed) loadList();
    } catch {
      setErrorMsg('Network error submitting code');
    } finally {
      setSubmitting(false);
    }
  };

  const handleGiveUp = async () => {
    if (!detail) return;
    if (!user) {
      setShowAuth(true);
      return;
    }
    const res = await fetch(`/api/practice/${encodeURIComponent(detail.id)}/give-up`, {
      method: 'POST',
      headers: authHeaders(),
      credentials: 'include',
    });
    const data = await res.json();
    if (res.ok && data.solution) {
      setDetail({ ...detail, solution: data.solution });
      setLeftTab('stuck');
    }
  };

  const handleRunEdgeCase = async (customStdin?: string) => {
    if (!detail) return;
    const stdinToUse = customStdin ?? edgeInput;
    if (customStdin !== undefined) setEdgeInput(customStdin);
    setRunningEdge(true);
    try {
      const res = await fetch(`/api/practice/${encodeURIComponent(detail.id)}/edge-test`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ language: selectedLang, code: activeCode, stdin: stdinToUse }),
      });
      const data = await res.json();
      setEdgeOut({ stdout: data.stdout || '', stderr: data.stderr || '', exitCode: data.exitCode ?? 0 });
    } catch {
      setEdgeOut({ stdout: '', stderr: 'Failed to run edge case', exitCode: 1 });
    } finally {
      setRunningEdge(false);
    }
  };

  const handleRunMiniReplay = async () => {
    if (!detail) return;
    setRunningTrace(true);
    setTraceSteps([]);
    setTraceIdx(0);
    try {
      const res = await fetch('/api/debug/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders() },
        body: JSON.stringify({
          language: selectedLang,
          code: activeCode,
          stdin: detail.visibleTestCases?.[0]?.stdin || '',
          breakpoints: [],
        }),
      });
      const data = await res.json();
      if (Array.isArray(data.steps)) {
        setTraceSteps(
          data.steps.slice(0, 40).map((s: { line: number; stdout?: string; variables?: Record<string, { display: string }> }) => ({
            line: s.line,
            stdout: s.stdout,
            vars: Object.entries(s.variables || {})
              .filter(([k]) => !k.startsWith('__'))
              .slice(0, 5)
              .map(([k, v]) => `${k}=${v.display}`)
              .join(', '),
          }))
        );
      }
    } catch {
      // ignore
    } finally {
      setRunningTrace(false);
    }
  };

  const handleOpenInCompiler = () => {
    if (!detail) return;
    loadPracticeProblem(
      {
        problemId: detail.id,
        orderNum: detail.orderNum,
        title: detail.title,
        level: detail.level,
        topic: detail.topic,
        description: detail.description,
        language: selectedLang,
        optimalTime: detail.complexity?.optimal_time,
        visibleTestCases: detail.visibleTestCases,
      },
      activeCode
    );
    navigate('/editor');
  };

  const handleShareProgress = async () => {
    const summary = `Box Code Practice Progress 🚀\nSolved: ${solvedCount}/${problems.length} problems\nStreak: ${streak} 🔥\n${levelBreakdown
      .map((b) => `${b.lvl}: ${b.done}/${b.total}`)
      .join(' · ')}\nPractice at ${window.location.origin}/practice`;
    try {
      await navigator.clipboard.writeText(summary);
      setCopiedShare(true);
      setTimeout(() => setCopiedShare(false), 2500);
    } catch {
      // ignore
    }
  };

  const handleCreateProblem = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch('/api/practice', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders() },
      credentials: 'include',
      body: JSON.stringify({
        title: newTitle,
        description: newDesc,
        language: newLang,
        difficulty: newDiff,
        starter: newStarter,
        testCases: [{ stdin: newStdin, expected_stdout: newExpected }],
        hints: ['Break the problem into smaller steps.'],
      }),
    });
    if (res.ok) {
      setShowCreateModal(false);
      setNewTitle('');
      setNewDesc('');
      loadList();
    }
  };

  // ===================== DETAIL / PLAYGROUND VIEW =====================
  if (problemId) {
    const targetSec = detail ? LEVEL_TARGETS_SEC[detail.level] || 1200 : 1200;
    const remainRatio = Math.max(0, (targetSec - elapsedSec) / targetSec);
    const timerTone =
      !pressureMode
        ? 'text-slate-300 border-slate-700 bg-slate-900'
        : remainRatio <= 0.2
          ? 'text-rose-300 border-rose-500/50 bg-rose-500/15 animate-pulse'
          : remainRatio <= 0.5
            ? 'text-amber-300 border-amber-500/40 bg-amber-500/10'
            : 'text-emerald-300 border-emerald-500/30 bg-emerald-500/10';

    const followUps = detail
      ? [
          {
            q: `Can you solve "${detail.title}" with better space or single-pass constraints?`,
            a: `Aim for ${detail.complexity?.optimal_time || 'optimal'} time and ${detail.complexity?.optimal_space || 'minimal'} space using ${detail.pattern}. Watch for sorted/streaming trade-offs.`,
          },
          {
            q: `What edge cases would a ${detail.companies[0] || 'senior'} interviewer test first?`,
            a: 'Empty input, single-element input, duplicate values, negative numbers / zero, and maximum constraint bounds.',
          },
          {
            q: `How does ${detail.pattern} compare to a brute-force approach?`,
            a: `Brute force runs in ${detail.complexity?.brute_time || 'O(n²)'} (${detail.complexity?.brute_space || 'O(1)'}), whereas ${detail.pattern} achieves ${detail.complexity?.optimal_time || 'optimal'} time.`,
          },
        ]
      : [];

    return (
      <div className="h-dvh lg:h-auto lg:min-h-screen bg-[#12121A] text-slate-100 flex flex-col overflow-hidden lg:overflow-visible">
        <WorldSwitcher activeWorld="practice" onOpenAuth={() => setShowAuth(true)} />

        {/* Sub-header for problem */}
        <header className="border-b border-emerald-500/15 bg-[#151520] px-3 sm:px-4 py-2 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <Link
              to="/practice"
              className="inline-flex items-center gap-1 text-xs text-slate-300 hover:text-emerald-300 px-2 py-1 rounded-lg border border-slate-800 bg-[#0F0F16] shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">All ({problems.length || 508})</span>
            </Link>
            {detail && (
              <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
                <span className="font-mono text-xs text-emerald-400 font-bold shrink-0">#{detail.orderNum}</span>
                <h1 className="font-semibold text-xs sm:text-base truncate">{detail.title}</h1>
                <span className={`text-[10px] font-bold px-1.5 sm:px-2 py-0.5 rounded border shrink-0 ${LEVEL_COLORS[detail.level]}`}>
                  {detail.level}
                  <span className="hidden sm:inline"> {detail.levelName}</span>
                </span>
                <span className="hidden md:inline text-[11px] px-2 py-0.5 rounded bg-slate-800 text-slate-300">
                  {detail.topic} · {detail.pattern}
                </span>
              </div>
            )}
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              onClick={() => setPressureMode((v) => !v)}
              className={`inline-flex items-center gap-1 text-[11px] sm:text-xs font-mono px-2 py-1 rounded-lg border ${timerTone}`}
              title="Toggle Pressure Timer (turns amber at 50% remaining, red at 20%)"
            >
              <Timer className="w-3.5 h-3.5" />
              <span>{formatTimer(elapsedSec)}</span>
              <span className="hidden sm:inline text-[10px] opacity-75">
                / {Math.round(targetSec / 60)}m
              </span>
            </button>

            <button
              onClick={handleOpenInCompiler}
              className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg bg-[#4F46E5] hover:bg-indigo-500 text-white text-xs font-semibold shadow-sm"
              title="Open in Full Compiler & Debugger"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span className="sm:hidden">IDE</span>
              <span className="hidden sm:inline">Open in Full Compiler →</span>
            </button>
          </div>
        </header>

        {/* Mobile Segmented Switcher: Problem | Code | Tests */}
        {!loadingDetail && detail && (
          <div className="lg:hidden px-3 py-1.5 border-b border-slate-800/90 bg-[#101018] shrink-0">
            <div className="grid grid-cols-3 gap-1 p-0.5 rounded-xl bg-[#0A0A0F] border border-slate-800 text-xs font-semibold">
              <button
                type="button"
                onClick={() => setMobilePane('problem')}
                className={`py-1.5 rounded-lg flex items-center justify-center gap-1.5 transition-colors ${
                  mobilePane === 'problem'
                    ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/35'
                    : 'text-slate-400'
                }`}
              >
                <BookOpen className="w-3.5 h-3.5" />
                <span>Problem</span>
              </button>
              <button
                type="button"
                onClick={() => setMobilePane('code')}
                className={`py-1.5 rounded-lg flex items-center justify-center gap-1.5 transition-colors ${
                  mobilePane === 'code'
                    ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/35'
                    : 'text-slate-400'
                }`}
              >
                <Code2 className="w-3.5 h-3.5" />
                <span>Code</span>
              </button>
              <button
                type="button"
                onClick={() => setMobilePane('tests')}
                className={`py-1.5 rounded-lg flex items-center justify-center gap-1.5 transition-colors ${
                  mobilePane === 'tests'
                    ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/35'
                    : 'text-slate-400'
                }`}
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>
                  Tests
                  {submitRes ? ` (${submitRes.passedCount}/${submitRes.totalCount})` : ''}
                </span>
              </button>
            </div>
          </div>
        )}

        {loadingDetail || !detail ? (
          <div className="p-10 text-center text-slate-400">Loading problem playground...</div>
        ) : (
          <main className="flex-1 min-h-0 max-w-7xl w-full mx-auto p-2.5 sm:p-4 grid grid-cols-1 lg:grid-cols-12 gap-4 overflow-y-auto lg:overflow-visible">
            {/* LEFT PANE: Problem / Stuck / Compare / Interview */}
            <div
              className={`${
                mobilePane === 'problem' ? 'flex' : 'hidden lg:flex'
              } lg:col-span-5 bg-[#161622] border border-slate-800/90 rounded-2xl flex-col overflow-hidden min-h-0`}
            >
              <div className="flex border-b border-slate-800 bg-[#12121B] text-xs font-medium overflow-x-auto">
                {[
                  { id: 'desc', label: 'Problem', icon: BookOpen },
                  { id: 'stuck', label: "I'm Stuck", icon: HelpCircle },
                  { id: 'compare', label: 'Complexity', icon: Layers },
                  { id: 'interview', label: 'Follow-Ups', icon: MessageSquare },
                ].map((t) => {
                  const Icon = t.icon;
                  const active = leftTab === t.id;
                  return (
                    <button
                      key={t.id}
                      onClick={() => setLeftTab(t.id as typeof leftTab)}
                      className={`flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2.5 whitespace-nowrap border-b-2 transition-colors ${
                        active
                          ? 'border-emerald-400 text-emerald-300 bg-emerald-500/5'
                          : 'border-transparent text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      <span>{t.label}</span>
                    </button>
                  );
                })}
              </div>

              <div className="p-4 sm:p-5 space-y-4 overflow-y-auto max-h-[75vh] text-sm">
                {leftTab === 'desc' && (
                  <>
                    <div className="flex flex-wrap gap-1.5">
                      {detail.companies.map((c) => (
                        <span
                          key={c}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-800/90 border border-slate-700 text-[11px] text-slate-300"
                        >
                          <Building2 className="w-3 h-3 text-emerald-400" />
                          {c}
                        </span>
                      ))}
                    </div>

                    <p className="text-slate-200 whitespace-pre-wrap leading-relaxed">{detail.description}</p>

                    {detail.examples.length > 0 && (
                      <div className="space-y-2">
                        <div className="text-xs font-semibold uppercase tracking-wider text-emerald-400">
                          Examples
                        </div>
                        {detail.examples.map((ex, i) => (
                          <div key={i} className="p-3 rounded-xl bg-[#0D0D14] border border-slate-800 text-xs font-mono space-y-1">
                            <div>
                              <span className="text-slate-500">Input: </span>
                              <span className="text-slate-200">{ex.input}</span>
                            </div>
                            <div>
                              <span className="text-slate-500">Output: </span>
                              <span className="text-emerald-300">{ex.output}</span>
                            </div>
                            {ex.explanation && (
                              <div className="text-slate-400 font-sans pt-0.5">{ex.explanation}</div>
                            )}
                          </div>
                        ))}
                      </div>
                    )}

                    {detail.constraints.length > 0 && (
                      <div className="space-y-1.5">
                        <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                          Constraints
                        </div>
                        <ul className="list-disc pl-4 space-y-1 text-xs text-slate-300 font-mono">
                          {detail.constraints.map((c, i) => (
                            <li key={i}>{c}</li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {detail.interviewTips.length > 0 && (
                      <div className="p-3 rounded-xl bg-emerald-950/25 border border-emerald-500/20 space-y-1">
                        <div className="text-xs font-semibold text-emerald-300 flex items-center gap-1.5">
                          <Sparkles className="w-3.5 h-3.5" />
                          Interview Tip
                        </div>
                        {detail.interviewTips.map((tip, i) => (
                          <p key={i} className="text-xs text-slate-300">
                            • {tip}
                          </p>
                        ))}
                      </div>
                    )}
                  </>
                )}

                {leftTab === 'stuck' && (
                  <div className="space-y-4">
                    <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/25 text-xs text-amber-200">
                      Structured unblocking: reveal hints one step at a time before unlocking the pattern or full solution.
                    </div>

                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-slate-300">
                          Step 1 · Progressive Hints ({hintsShown}/{detail.hints.length})
                        </span>
                        {hintsShown < detail.hints.length && (
                          <button
                            onClick={() => setHintsShown((h) => h + 1)}
                            className="inline-flex items-center gap-1 text-xs px-2.5 py-1 rounded bg-amber-500/20 text-amber-300 hover:bg-amber-500/30"
                          >
                            <Lightbulb className="w-3.5 h-3.5" />
                            Reveal Hint {hintsShown + 1}
                          </button>
                        )}
                      </div>
                      {detail.hints.slice(0, hintsShown).map((h, i) => (
                        <div key={i} className="p-2.5 rounded-lg bg-[#0D0D14] border border-amber-500/20 text-xs text-slate-200">
                          <span className="font-bold text-amber-400">Hint {i + 1}: </span>
                          {h}
                        </div>
                      ))}
                    </div>

                    <div className="space-y-2 pt-2 border-t border-slate-800">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-slate-300">Step 2 · Pattern & Approach</span>
                        {!showApproach && (
                          <button
                            onClick={() => setShowApproach(true)}
                            className="text-xs px-2.5 py-1 rounded bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25"
                          >
                            Show Approach
                          </button>
                        )}
                      </div>
                      {showApproach && (
                        <div className="p-3 rounded-lg bg-[#0D0D14] border border-emerald-500/25 text-xs text-slate-200 space-y-1">
                          <div className="font-semibold text-emerald-300">Pattern: {detail.pattern}</div>
                          <p>{detail.solutionApproach}</p>
                        </div>
                      )}
                    </div>

                    <div className="space-y-2 pt-2 border-t border-slate-800">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-slate-300">Step 3 · Reference Solution</span>
                        {!detail.solution && !submitRes?.solution && (
                          <button
                            onClick={handleGiveUp}
                            className="inline-flex items-center gap-1 text-xs px-2.5 py-1 rounded border border-rose-500/30 text-rose-300 hover:bg-rose-500/15"
                          >
                            <ShieldAlert className="w-3.5 h-3.5" />
                            Give Up & Reveal
                          </button>
                        )}
                      </div>
                      {(detail.solution || submitRes?.solution) && (
                        <pre className="p-3 rounded-xl bg-[#0B0B11] border border-slate-800 text-xs font-mono text-emerald-300 overflow-x-auto">
                          {detail.solution || submitRes?.solution}
                        </pre>
                      )}
                    </div>
                  </div>
                )}

                {leftTab === 'compare' && (
                  <div className="space-y-4">
                    <div className="text-xs text-slate-400">
                      Compare Brute Force vs. Optimal approach & check your live code estimate.
                    </div>
                    <div className="rounded-xl border border-slate-800 overflow-hidden text-xs">
                      <table className="w-full text-left">
                        <thead className="bg-[#0D0D14] text-slate-400">
                          <tr>
                            <th className="p-2.5">Approach</th>
                            <th className="p-2.5">Time</th>
                            <th className="p-2.5">Space</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-800">
                          <tr>
                            <td className="p-2.5 font-medium text-slate-300">Brute Force</td>
                            <td className="p-2.5 font-mono text-rose-300">{detail.complexity?.brute_time || 'O(n²)'}</td>
                            <td className="p-2.5 font-mono text-slate-300">{detail.complexity?.brute_space || 'O(1)'}</td>
                          </tr>
                          <tr className="bg-emerald-500/5">
                            <td className="p-2.5 font-semibold text-emerald-300">Optimal ({detail.pattern})</td>
                            <td className="p-2.5 font-mono text-emerald-300">{detail.complexity?.optimal_time || 'O(n)'}</td>
                            <td className="p-2.5 font-mono text-emerald-300">{detail.complexity?.optimal_space || 'O(n)'}</td>
                          </tr>
                          {complexityEstimate && (
                            <tr className="bg-indigo-500/5">
                              <td className="p-2.5 font-semibold text-indigo-300">Your Code (Live Static)</td>
                              <td className="p-2.5 font-mono text-indigo-200">{complexityEstimate.time}</td>
                              <td className="p-2.5 font-mono text-indigo-200">{complexityEstimate.space}</td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    </div>
                    {complexityEstimate && (
                      <div className="p-3 rounded-xl bg-[#0D0D14] border border-slate-800 text-xs text-slate-300">
                        <span className="font-semibold text-slate-200">Static Analysis: </span>
                        {complexityEstimate.reason}
                      </div>
                    )}
                  </div>
                )}

                {leftTab === 'interview' && (
                  <div className="space-y-3">
                    <div className="text-xs text-slate-400">
                      Practice answering real MNC follow-up questions out loud before revealing the expected answer.
                    </div>
                    {followUps.map((item, idx) => {
                      const shown = revealedFollowups.includes(idx);
                      return (
                        <div key={idx} className="p-3 rounded-xl bg-[#0D0D14] border border-slate-800 space-y-2">
                          <div className="text-xs font-semibold text-slate-200">
                            Q{idx + 1}. {item.q}
                          </div>
                          {shown ? (
                            <div className="text-xs text-emerald-300 border-t border-slate-800 pt-2">
                              {item.a}
                            </div>
                          ) : (
                            <button
                              onClick={() => setRevealedFollowups((prev) => [...prev, idx])}
                              className="text-[11px] px-2 py-1 rounded bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25"
                            >
                              Reveal Interviewer Expectation
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            {/* RIGHT PANE: Multi-Language Editor + Live Complexity + Playground Tools */}
            <div
              className={`${
                mobilePane === 'problem' ? 'hidden lg:flex' : 'flex'
              } lg:col-span-7 flex-col gap-3 min-h-0`}
            >
              <div
                className={`${
                  mobilePane === 'code' ? 'flex flex-1 min-h-0' : 'hidden lg:flex'
                } bg-[#161622] border border-slate-800/90 rounded-2xl overflow-hidden flex-col`}
              >
                {/* Editor Toolbar */}
                <div className="px-3 py-2 border-b border-slate-800 bg-[#12121B] flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
                    {PLAYGROUND_LANGS.map((l) => (
                      <button
                        key={l.id}
                        onClick={() => setSelectedLang(l.id)}
                        className={`px-2.5 py-1 rounded-md text-xs font-medium shrink-0 transition-colors ${
                          selectedLang === l.id
                            ? 'bg-emerald-500 text-slate-950 font-semibold'
                            : 'bg-slate-900 text-slate-300 hover:bg-slate-800'
                        }`}
                      >
                        {l.label}
                      </button>
                    ))}
                  </div>

                  <div className="hidden lg:flex items-center gap-2 shrink-0">
                    {complexityEstimate && (
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-mono border ${
                          complexityEstimate.matchesOptimal === true
                            ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                            : complexityEstimate.matchesOptimal === false
                              ? 'bg-amber-500/10 border-amber-500/30 text-amber-300'
                              : 'bg-slate-900 border-slate-700 text-slate-300'
                        }`}
                        title={`Rule-based static estimate: ${complexityEstimate.reason}`}
                      >
                        <Activity className="w-3 h-3" />
                        {complexityEstimate.time} · {complexityEstimate.space}
                      </span>
                    )}
                    <button
                      onClick={handleRunMiniReplay}
                      disabled={runningTrace}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-700 text-xs text-slate-200 hover:bg-slate-800 disabled:opacity-50"
                      title="Step through execution trace on Test Case 1"
                    >
                      <Zap className="w-3.5 h-3.5 text-amber-400" />
                      <span>{runningTrace ? 'Tracing...' : 'Trace Replay'}</span>
                    </button>
                    <button
                      onClick={() => setShowSaveWs(true)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-amber-500/30 bg-amber-500/10 text-xs text-amber-300 hover:bg-amber-500/20"
                      title="Save solution to Local Workspace"
                    >
                      <Folder className="w-3.5 h-3.5" />
                      <span>{savedWsToast ? 'Saved!' : '+ Save WS'}</span>
                    </button>
                    <button
                      onClick={handleSubmit}
                      disabled={submitting}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold disabled:opacity-50"
                    >
                      <Play className="w-3.5 h-3.5" />
                      <span>{submitting ? 'Grading...' : 'Submit'}</span>
                    </button>
                  </div>
                </div>

                <div className="flex-1 min-h-[280px] lg:h-80 lg:flex-none bg-[#0D0D14]">
                  <CodeEditor
                    ref={practiceEditorRef}
                    value={activeCode}
                    language={selectedLang}
                    theme="dark"
                    fontSize={14}
                    onChange={(val) => setActiveCode(val)}
                    onRun={handleSubmit}
                  />
                </div>

                <div className="lg:hidden">
                  <SymbolBar
                    onInsert={(sym) => practiceEditorRef.current?.insertText(sym)}
                    onUndo={() => practiceEditorRef.current?.undo()}
                    onRedo={() => practiceEditorRef.current?.redo()}
                    onDismissKeyboard={() => (document.activeElement as HTMLElement | null)?.blur()}
                  />
                </div>
              </div>

              {/* Tests & Results Wrapper (dedicated tab on mobile, always visible on desktop) */}
              <div
                className={`${
                  mobilePane === 'tests' ? 'flex' : 'hidden lg:flex'
                } flex-col gap-3`}
              >

              {/* Mini Trace Replay Viewer */}
              {traceSteps.length > 0 && (
                <div className="p-3 rounded-xl bg-[#161622] border border-amber-500/30 text-xs space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-amber-300">
                      Test Case Replay · Step {traceIdx + 1} / {traceSteps.length} (Line {traceSteps[traceIdx]?.line})
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        onClick={() => setTraceIdx((i) => Math.max(0, i - 1))}
                        className="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700"
                      >
                        Prev
                      </button>
                      <button
                        onClick={() => setTraceIdx((i) => Math.min(traceSteps.length - 1, i + 1))}
                        className="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700"
                      >
                        Next
                      </button>
                    </div>
                  </div>
                  <div className="font-mono text-slate-300 bg-[#0D0D14] p-2 rounded">
                    Vars: {traceSteps[traceIdx]?.vars || '(none)'}
                  </div>
                </div>
              )}

              {/* Visible Cases + Edge Case Generator */}
              <div className="bg-[#161622] border border-slate-800/90 rounded-2xl p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                    Test Cases & Edge-Case Runner ({detail.visibleTestCases.length} visible + {detail.hiddenCount} hidden)
                  </span>
                  <div className="flex flex-wrap gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        setEdgeInput('');
                        document.getElementById('practice-custom-edge-input')?.focus();
                      }}
                      className="px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/30 text-[11px] text-emerald-300 hover:bg-emerald-500/25"
                    >
                      + New Test Case
                    </button>
                    <button
                      type="button"
                      onClick={handleOpenInCompiler}
                      className="px-2 py-0.5 rounded bg-indigo-500/15 border border-indigo-500/30 text-[11px] text-indigo-300 hover:bg-indigo-500/25"
                    >
                      + Create from this
                    </button>
                    {[
                      { label: 'Empty', val: '' },
                      { label: 'Single', val: '1\n' },
                      { label: 'Negatives', val: '-5 -1 0 -3\n' },
                      { label: 'Sorted', val: '1 2 3 4 5\n' },
                    ].map((preset) => (
                      <button
                        key={preset.label}
                        onClick={() => handleRunEdgeCase(preset.val)}
                        className="px-2 py-0.5 rounded bg-slate-900 border border-slate-700 text-[11px] text-slate-300 hover:border-emerald-500/40"
                      >
                        + {preset.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {detail.visibleTestCases.map((tc, i) => (
                    <button
                      key={i}
                      type="button"
                      onClick={() => handleRunEdgeCase(tc.stdin)}
                      className="text-left p-2.5 rounded-xl bg-[#0D0D14] border border-slate-800 hover:border-emerald-500/40 text-xs font-mono"
                    >
                      <div className="text-slate-500">Case #{i + 1} (click to run)</div>
                      <div className="text-slate-300 truncate">In: {tc.stdin.trim() || '(empty)'}</div>
                      <div className="text-emerald-300 truncate">Exp: {tc.expected_stdout.trim()}</div>
                    </button>
                  ))}
                </div>

                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    id="practice-custom-edge-input"
                    value={edgeInput}
                    onChange={(e) => setEdgeInput(e.target.value)}
                    placeholder="Custom stdin edge case..."
                    className="flex-1 px-3 py-1.5 rounded-lg bg-[#0D0D14] border border-slate-800 text-xs font-mono"
                  />
                  <button
                    onClick={() => handleRunEdgeCase()}
                    disabled={runningEdge}
                    className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200"
                  >
                    {runningEdge ? 'Running...' : 'Run Custom Case'}
                  </button>
                </div>

                {edgeOut && (
                  <div className="p-2.5 rounded-xl bg-[#0B0B11] border border-slate-800 text-xs font-mono">
                    <div className="text-slate-400">Exit: {edgeOut.exitCode}</div>
                    {edgeOut.stdout && <div className="text-emerald-300 whitespace-pre-wrap">{edgeOut.stdout}</div>}
                    {edgeOut.stderr && <div className="text-rose-300 whitespace-pre-wrap">{edgeOut.stderr}</div>}
                  </div>
                )}
              </div>

              {errorMsg && (
                <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-sm flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{errorMsg}</span>
                </div>
              )}

              {submitRes && (
                <div className="p-4 rounded-2xl bg-[#161622] border border-slate-800 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      {submitRes.allPassed ? (
                        <CheckCircle2 className="w-5 h-5 text-emerald-400" />
                      ) : (
                        <AlertCircle className="w-5 h-5 text-amber-400" />
                      )}
                      <span className="font-semibold text-sm">
                        {submitRes.allPassed
                          ? 'All Test Cases Passed!'
                          : `Passed ${submitRes.passedCount} / ${submitRes.totalCount} Tests`}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      {submitRes.allPassed && (
                        <button
                          type="button"
                          onClick={() => setShowSaveWs(true)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold"
                        >
                          <Folder className="w-3.5 h-3.5" />
                          <span>Save to Workspace</span>
                        </button>
                      )}
                      <span className="text-xs text-slate-400">
                        Attempt #{submitRes.attempts} · {submitRes.timeSpentSec}s
                      </span>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {submitRes.results.map((r) => (
                      <div
                        key={r.test}
                        className={`p-2.5 rounded-lg border text-xs ${
                          r.passed
                            ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-200'
                            : 'bg-rose-500/10 border-rose-500/25 text-rose-200'
                        }`}
                      >
                        <div className="font-semibold flex justify-between">
                          <span>
                            Test #{r.test} {r.hidden ? '(Hidden)' : ''}
                          </span>
                          <span>
                            {r.passed ? 'PASS' : 'FAIL'} · {r.time_ms}ms
                          </span>
                        </div>
                        {!r.hidden && !r.passed && (
                          <div className="mt-1 font-mono text-[11px] opacity-90">
                            <div>Expected: {r.expected?.trim()}</div>
                            <div>Got: {r.stdout?.trim() || r.stderr?.trim() || '(empty)'}</div>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
              </div>
            </div>
          </main>
        )}

        {/* Mobile Sticky Bottom Action Dock */}
        {!loadingDetail && detail && (
          <div className="lg:hidden px-3 pt-2 pb-[calc(8px+env(safe-area-inset-bottom,0px))] border-t border-emerald-500/15 bg-[#12121A]/95 backdrop-blur-md flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  handleRunEdgeCase(detail.visibleTestCases?.[0]?.stdin || '');
                  setMobilePane('tests');
                }}
                disabled={runningEdge}
                className="h-10 px-3 rounded-xl border border-slate-700 bg-[#161622] text-xs font-medium text-slate-200 flex items-center gap-1.5 active:scale-95 transition-transform disabled:opacity-50"
              >
                <Play className="w-3.5 h-3.5 text-emerald-400" />
                <span>{runningEdge ? 'Running' : 'Run Case'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  handleRunMiniReplay();
                  setMobilePane('tests');
                }}
                disabled={runningTrace}
                aria-label="Trace Replay"
                className="w-10 h-10 rounded-xl border border-slate-700 bg-[#161622] text-amber-400 flex items-center justify-center active:scale-95 transition-transform disabled:opacity-50"
              >
                <Zap className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setShowSaveWs(true)}
                aria-label="Save to Workspace"
                className="w-10 h-10 rounded-xl border border-amber-500/30 bg-amber-500/10 text-amber-300 flex items-center justify-center active:scale-95 transition-transform"
              >
                <Folder className="w-4 h-4" />
              </button>
            </div>

            <button
              type="button"
              onClick={handleSubmit}
              disabled={submitting}
              className="h-10 px-4 rounded-full bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold inline-flex items-center gap-1.5 active:scale-95 transition-transform disabled:opacity-50 shadow-lg"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              <span>{submitting ? 'Grading...' : 'Submit'}</span>
            </button>
          </div>
        )}

        {showSaveWs && detail && (
          <WorkspacePickerModal
            mode="save"
            initialFileName={`${detail.title.toLowerCase().replace(/[^a-z0-9]+/g, '_').slice(0, 28)}.${LANGUAGES[selectedLang]?.extension || 'py'}`}
            initialLanguage={selectedLang}
            initialContent={activeCode}
            initialFolder="practice"
            practiceLink={{
              problemId: detail.id,
              orderNum: detail.orderNum,
              title: detail.title,
            }}
            onClose={() => setShowSaveWs(false)}
            onSavedFile={() => {
              setSavedWsToast(true);
              setTimeout(() => setSavedWsToast(false), 2200);
            }}
          />
        )}

        {showAuth && <AuthModal onClose={() => setShowAuth(false)} />}
      </div>
    );
  }

  // ===================== BROWSE / LIST VIEW =====================
  return (
    <div className="min-h-screen bg-[#12121A] text-slate-100 flex flex-col">
      <WorldSwitcher activeWorld="practice" onOpenAuth={() => setShowAuth(true)} />

      <main className="flex-1 max-w-6xl w-full mx-auto px-3 sm:px-4 py-5 pb-24 md:pb-8 space-y-4 sm:space-y-5">
        {/* Top Stats + Share Progress */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
              <Compass className="w-6 h-6 text-emerald-400" />
              <span>Box Code Practice</span>
              <span className="text-xs font-mono px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                {problems.length} Problems · L1–L4
              </span>
            </h1>
            <p className="text-xs text-slate-400 mt-1">
              Curated DSA roadmap with instant multi-language grading, live complexity feedback & 1-click Full Compiler debugging.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500/10 border border-emerald-500/25 text-emerald-300 text-xs font-semibold">
              <Award className="w-3.5 h-3.5" />
              <span>
                {solvedCount}/{problems.length} Solved
              </span>
            </div>
            <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500/10 border border-amber-500/25 text-amber-300 text-xs font-semibold">
              <Flame className="w-3.5 h-3.5" />
              <span>Streak: {streak}</span>
            </div>
            <button
              onClick={handleShareProgress}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-700 bg-[#161622] hover:bg-slate-800 text-xs text-slate-200"
            >
              <Share2 className="w-3.5 h-3.5 text-emerald-400" />
              <span>{copiedShare ? 'Copied Progress!' : 'Share Progress'}</span>
            </button>
            {(user?.role === 'teacher' || user?.role === 'admin') && (
              <button
                onClick={() => setShowCreateModal(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Create Problem</span>
              </button>
            )}
          </div>
        </div>

        {/* Level Breakdown Cards (Swipeable app widgets on mobile, 4-col grid on sm+) */}
        <div className="flex overflow-x-auto snap-x snap-mandatory sm:grid sm:grid-cols-4 gap-2.5 no-scrollbar pb-0.5">
          {levelBreakdown.map((b) => {
            const pct = b.total > 0 ? Math.round((b.done / b.total) * 100) : 0;
            const active = levelFilter === b.lvl;
            return (
              <button
                key={b.lvl}
                onClick={() => setLevelFilter(active ? 'ALL' : b.lvl)}
                className={`min-w-[142px] sm:min-w-0 snap-start p-3 rounded-2xl border text-left transition-all active:scale-[0.98] shrink-0 ${
                  active
                    ? 'border-emerald-400 bg-emerald-500/15 shadow-[0_0_20px_rgba(16,185,129,0.15)]'
                    : 'border-slate-800/90 bg-[#161622] hover:border-slate-700'
                }`}
              >
                <div className="flex items-center justify-between text-xs font-semibold">
                  <span className={`px-1.5 py-0.5 rounded border text-[10px] ${LEVEL_COLORS[b.lvl]}`}>
                    {b.lvl}
                  </span>
                  <span className="font-mono text-slate-400">
                    {b.done}/{b.total}
                  </span>
                </div>
                <div className="mt-2 h-1.5 rounded-full bg-slate-800 overflow-hidden">
                  <div className="h-full bg-emerald-500" style={{ width: `${pct}%` }} />
                </div>
              </button>
            );
          })}
        </div>

        {/* Daily Challenge Banner */}
        {dailyProblem && (
          <div className="p-4 rounded-2xl bg-gradient-to-r from-emerald-950/60 via-[#161622] to-[#161622] border border-emerald-500/35 flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-1">
              <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-400 flex items-center gap-1.5">
                <Flame className="w-3.5 h-3.5" />
                <span>Today&apos;s Daily Challenge · #{dailyProblem.orderNum}</span>
              </div>
              <div className="text-base font-bold text-white">{dailyProblem.title}</div>
              <div className="text-xs text-slate-300 flex flex-wrap items-center gap-2">
                <span>{dailyProblem.level} {dailyProblem.levelName}</span>
                <span>·</span>
                <span>{dailyProblem.topic}</span>
                <span>·</span>
                <span className="text-emerald-300">{dailyProblem.pattern}</span>
                {dailyProblem.companies.slice(0, 3).map((c) => (
                  <span key={c} className="px-1.5 py-0.5 rounded bg-slate-800/80 text-[10px]">
                    {c}
                  </span>
                ))}
              </div>
            </div>
            <Link
              to={`/practice/${dailyProblem.id}`}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs"
            >
              <span>Solve Daily</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        )}

        {/* Filter Bar (compact toggle on mobile, full inline on sm+) */}
        <div className="p-2.5 sm:p-3 rounded-xl bg-[#161622] border border-slate-800 space-y-2">
          <div className="flex items-center gap-2">
            <div className="relative flex-1 min-w-0">
              <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search #, title, pattern, company..."
                className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-[#0D0D14] border border-slate-800 text-xs text-slate-200 focus:outline-none focus:border-emerald-500/50"
              />
            </div>

            <button
              type="button"
              onClick={() => setShowMobileFilters((v) => !v)}
              className={`sm:hidden inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium shrink-0 ${
                showMobileFilters || levelFilter !== 'ALL' || topicFilter !== 'ALL' || companyFilter !== 'ALL' || statusFilter !== 'ALL'
                  ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                  : 'border-slate-800 bg-[#0D0D14] text-slate-300'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>Filters</span>
            </button>
          </div>

          <div
            className={`${
              showMobileFilters ? 'grid grid-cols-2' : 'hidden'
            } sm:flex sm:flex-wrap items-center gap-2`}
          >
            <select
              value={levelFilter}
              onChange={(e) => setLevelFilter(e.target.value as typeof levelFilter)}
              className="px-2.5 py-1.5 rounded-lg bg-[#0D0D14] border border-slate-800 text-xs text-slate-200"
            >
              <option value="ALL">All Levels</option>
              <option value="L1">L1 Basic</option>
              <option value="L2">L2 Easy</option>
              <option value="L3">L3 Medium</option>
              <option value="L4">L4 Hard</option>
            </select>

            <select
              value={topicFilter}
              onChange={(e) => setTopicFilter(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg bg-[#0D0D14] border border-slate-800 text-xs text-slate-200"
            >
              <option value="ALL">All Topics ({topics.length})</option>
              {topics.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>

            <select
              value={companyFilter}
              onChange={(e) => setCompanyFilter(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg bg-[#0D0D14] border border-slate-800 text-xs text-slate-200"
            >
              <option value="ALL">All Companies</option>
              {companies.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
              className="px-2.5 py-1.5 rounded-lg bg-[#0D0D14] border border-slate-800 text-xs text-slate-200"
            >
              <option value="ALL">All Status</option>
              <option value="SOLVED">Solved</option>
              <option value="UNSOLVED">Unsolved</option>
            </select>
          </div>
        </div>

        {/* App Cards on Mobile, 48px Compact Browse Rows on Desktop */}
        {loadingList ? (
          <div className="p-10 text-center text-slate-400 text-sm">Loading problem catalog...</div>
        ) : (
          <>
            {/* Mobile Native Card List */}
            <div className="sm:hidden space-y-2.5">
              {pageItems.map((p) => (
                <Link
                  key={p.id}
                  to={`/practice/${p.id}`}
                  className="block rounded-2xl border border-slate-800/90 bg-[#161622] p-3.5 active:scale-[0.985] transition-all shadow-sm"
                >
                  <div className="flex items-start justify-between gap-2.5">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <span className="mt-0.5 shrink-0">
                        {p.solved ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                        ) : (
                          <Code2 className="w-4 h-4 text-slate-500" />
                        )}
                      </span>
                      <div className="min-w-0 space-y-1">
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono text-[11px] font-semibold text-emerald-400">
                            #{p.orderNum}
                          </span>
                          <span className="text-sm font-semibold text-slate-100 leading-snug line-clamp-1">
                            {p.title}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-400">
                          <span className="px-1.5 py-0.5 rounded-md bg-[#0D0D14] border border-slate-800 text-slate-300">
                            {p.topic}
                          </span>
                          {p.pattern && <span className="truncate max-w-[160px]">{p.pattern}</span>}
                        </div>
                      </div>
                    </div>
                    <div className="flex flex-col items-end gap-1.5 shrink-0">
                      <span className={`text-[10px] font-bold px-2 py-0.5 rounded-md border ${LEVEL_COLORS[p.level]}`}>
                        {p.level}
                      </span>
                      <ArrowRight className="w-3.5 h-3.5 text-emerald-400 opacity-80" />
                    </div>
                  </div>
                </Link>
              ))}
              {pageItems.length === 0 && (
                <div className="p-8 rounded-2xl border border-slate-800 bg-[#161622] text-center text-xs text-slate-400">
                  No problems match your current filters.
                </div>
              )}
            </div>

            {/* Desktop Compact List */}
            <div className="hidden sm:block rounded-2xl border border-slate-800 bg-[#161622] overflow-hidden divide-y divide-slate-800/80">
              {pageItems.map((p) => (
                <Link
                  key={p.id}
                  to={`/practice/${p.id}`}
                  className="h-12 px-4 flex items-center justify-between gap-3 hover:bg-emerald-500/5 transition-colors text-xs"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="w-9 font-mono text-slate-500 shrink-0">#{p.orderNum}</span>
                    {p.solved ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                    ) : (
                      <Code2 className="w-4 h-4 text-slate-600 shrink-0" />
                    )}
                    <span className="font-semibold text-slate-100 truncate">{p.title}</span>
                    <span className="hidden md:inline text-[11px] text-slate-400 truncate">
                      {p.topic} · {p.pattern}
                    </span>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <div className="hidden lg:flex items-center gap-1">
                      {p.companies.slice(0, 2).map((c) => (
                        <span
                          key={c}
                          className="px-1.5 py-0.5 rounded bg-slate-900 border border-slate-800 text-[10px] text-slate-400"
                        >
                          {c}
                        </span>
                      ))}
                    </div>
                    <span className={`text-[10px] font-bold px-2 py-0.5 rounded border ${LEVEL_COLORS[p.level]}`}>
                      {p.level}
                    </span>
                    {p.timeSpentSec !== null && (
                      <span className="hidden sm:inline-flex items-center gap-1 text-[11px] text-slate-400 font-mono">
                        <Clock className="w-3 h-3" />
                        {p.timeSpentSec}s
                      </span>
                    )}
                    <ArrowRight className="w-3.5 h-3.5 text-emerald-400" />
                  </div>
                </Link>
              ))}
              {pageItems.length === 0 && (
                <div className="p-8 text-center text-xs text-slate-400">
                  No problems match your current filters.
                </div>
              )}
            </div>
          </>
        )}

        {/* Pagination */}
        {totalPages > 1 && (
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>
              Showing {(page - 1) * PAGE_SIZE + 1}–{Math.min(page * PAGE_SIZE, filteredProblems.length)} of{' '}
              {filteredProblems.length}
            </span>
            <div className="flex items-center gap-1.5">
              <button
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="p-1.5 rounded-lg border border-slate-800 bg-[#161622] disabled:opacity-40"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="px-2 font-mono">
                {page} / {totalPages}
              </span>
              <button
                disabled={page >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="p-1.5 rounded-lg border border-slate-800 bg-[#161622] disabled:opacity-40"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
      </main>

      {showCreateModal && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
          <form
            onSubmit={handleCreateProblem}
            className="w-full max-w-lg rounded-2xl bg-[#161622] border border-slate-800 p-5 space-y-3"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-bold text-base">Create Custom Practice Problem</h2>
              <button type="button" onClick={() => setShowCreateModal(false)}>
                <X className="w-4 h-4 text-slate-400" />
              </button>
            </div>
            <input
              required
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder="Problem title"
              className="w-full px-3 py-2 rounded-lg bg-[#0D0D14] border border-slate-800 text-sm"
            />
            <textarea
              required
              value={newDesc}
              onChange={(e) => setNewDesc(e.target.value)}
              placeholder="Problem statement & constraints"
              className="w-full h-24 px-3 py-2 rounded-lg bg-[#0D0D14] border border-slate-800 text-sm"
            />
            <div className="grid grid-cols-2 gap-2">
              <select
                value={newLang}
                onChange={(e) => setNewLang(e.target.value)}
                className="px-3 py-2 rounded-lg bg-[#0D0D14] border border-slate-800 text-sm"
              >
                <option value="python">Python</option>
                <option value="c">C</option>
                <option value="js">JavaScript</option>
                <option value="cpp">C++</option>
                <option value="java">Java</option>
              </select>
              <select
                value={newDiff}
                onChange={(e) => setNewDiff(e.target.value as 'easy' | 'medium' | 'hard')}
                className="px-3 py-2 rounded-lg bg-[#0D0D14] border border-slate-800 text-sm"
              >
                <option value="easy">Easy</option>
                <option value="medium">Medium</option>
                <option value="hard">Hard</option>
              </select>
            </div>
            <textarea
              value={newStarter}
              onChange={(e) => setNewStarter(e.target.value)}
              placeholder="Starter code"
              className="w-full h-20 px-3 py-2 rounded-lg bg-[#0D0D14] border border-slate-800 text-xs font-mono"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                value={newStdin}
                onChange={(e) => setNewStdin(e.target.value)}
                placeholder="Test stdin (e.g. 2 3)"
                className="px-3 py-2 rounded-lg bg-[#0D0D14] border border-slate-800 text-xs font-mono"
              />
              <input
                value={newExpected}
                onChange={(e) => setNewExpected(e.target.value)}
                placeholder="Expected stdout (e.g. 5)"
                className="px-3 py-2 rounded-lg bg-[#0D0D14] border border-slate-800 text-xs font-mono"
              />
            </div>
            <button
              type="submit"
              className="w-full py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-sm"
            >
              Publish Problem
            </button>
          </form>
        </div>
      )}

      {showAuth && <AuthModal onClose={() => setShowAuth(false)} />}
      <MobileTabBar active="practice" />
    </div>
  );
}
