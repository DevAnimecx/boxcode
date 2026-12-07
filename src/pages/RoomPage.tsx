import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Bug,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Eye,
  Keyboard,
  Loader2,
  Monitor,
  Play,
  Radio,
  Send,
  SkipBack,
  SkipForward,
  Terminal,
  Trophy,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import { AuthModal } from '../components/AuthModal';
import { CodeEditor, type CodeEditorHandle } from '../components/CodeEditor';
import { DebugDock } from '../components/DebugDock';
import { DebugVisualizer } from '../components/DebugVisualizer';
import { HtmlPreview } from '../components/HtmlPreview';
import { MobileTabBar } from '../components/MobileTabBar';
import { OutputPanel } from '../components/OutputPanel';
import { SymbolBar } from '../components/SymbolBar';
import { WorldSwitcher } from '../components/WorldSwitcher';
import { LANGUAGES, LANGUAGE_LIST, type LanguageId } from '../data/languages';
import { STARTER_TEMPLATES } from '../data/templates';
import { useAuthStore } from '../store/useAuthStore';
import { useDebugStore, type DebugTraceResult, type DebugValue } from '../store/useDebugStore';
import { resolveTheme, useEditorStore, type RunHistoryItem } from '../store/useEditorStore';
import { Link, navigate } from '../utils/router';
import { useCodeRunner } from '../utils/useRunner';

interface Participant {
  id: string;
  room_code: string;
  name: string;
  joined_at: number;
  last_seen: number;
  has_run: number;
  last_run_at: number | null;
  last_code: string;
  last_stdout: string;
  last_stderr: string;
  last_exit_code: number | null;
  last_exec_time_ms: number | null;
}

interface RoomState {
  code: string;
  title: string;
  teacherName: string;
  language: LanguageId;
  starterCode: string;
  htmlCode: string;
  cssCode: string;
  jsCode: string;
  isActive: boolean;
}

function toInlineMap(vars?: Record<string, DebugValue>): Record<string, string> | undefined {
  if (!vars) return undefined;
  return Object.fromEntries(
    Object.entries(vars)
      .filter(([k]) => !k.startsWith('__'))
      .map(([k, v]) => [k, v.display])
  );
}

function getTeacherTokenKey(code: string) {
  return `boxcode_teacher_${code.toUpperCase()}`;
}
function getStudentMetaKey(code: string) {
  return `boxcode_student_${code.toUpperCase()}`;
}

export function RoomPage({ roomCode }: { roomCode?: string }) {
  const { theme, fontSize, upsertRoomTab } = useEditorStore();
  const { user, accessToken, authHeaders } = useAuthStore();
  const resolvedTheme = resolveTheme(theme);
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  // Lobby form state
  const [createTitle, setCreateTitle] = useState('CS101 Lab');
  const [teacherName, setTeacherName] = useState('Prof. Sharma');
  const [createLang, setCreateLang] = useState<LanguageId>('c');
  const [creating, setCreating] = useState(false);

  const [joinCodeInput, setJoinCodeInput] = useState(roomCode || '');
  const [studentNameInput, setStudentNameInput] = useState('');

  // Active room state
  const normalizedCode = roomCode ? roomCode.toUpperCase().trim() : '';
  const [role, setRole] = useState<'teacher' | 'student' | null>(null);
  const [room, setRoom] = useState<RoomState | null>(null);
  const [participants, setParticipants] = useState<Participant[]>([]);
  const [selectedStudentId, setSelectedStudentId] = useState<string | null>(null);
  const [roomError, setRoomError] = useState<string | null>(null);
  const [needsStudentName, setNeedsStudentName] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);

  // Teacher editor state
  const [teacherLang, setTeacherLang] = useState<LanguageId>('c');
  const [teacherCode, setTeacherCode] = useState(LANGUAGES.c.starterCode);
  const [teacherHtml, setTeacherHtml] = useState(LANGUAGES.html.starterHtml || '');
  const [teacherCss, setTeacherCss] = useState(LANGUAGES.html.starterCss || '');
  const [teacherJs, setTeacherJs] = useState(LANGUAGES.html.starterJs || '');
  const [teacherWebSub, setTeacherWebSub] = useState<'html' | 'css' | 'js'>('html');
  const [broadcastFlash, setBroadcastFlash] = useState(false);
  const [teacherDebugTrace, setTeacherDebugTrace] = useState<DebugTraceResult | null>(null);
  const [teacherDebugStep, setTeacherDebugStep] = useState(0);
  const [teacherTracing, setTeacherTracing] = useState(false);

  // Classroom Mirror & Timed Race Mode
  const [mirrorEnabled, setMirrorEnabled] = useState(false);
  const [teacherCursorLine, setTeacherCursorLine] = useState(1);
  const [mirrorState, setMirrorState] = useState<{
    enabled: boolean;
    code: string;
    language: LanguageId;
    cursorLine: number;
  } | null>(null);
  const [showStudentMirror, setShowStudentMirror] = useState(false);
  const [studentCursorLine, setStudentCursorLine] = useState(1);

  const [showRaceBuilder, setShowRaceBuilder] = useState(false);
  const [racePromptInput, setRacePromptInput] = useState('Print the sum of numbers 1 to 10 (55)');
  const [raceExpectedInput, setRaceExpectedInput] = useState('55');
  const [raceMinutesInput, setRaceMinutesInput] = useState(5);
  const [raceState, setRaceState] = useState<{
    active: boolean;
    prompt: string;
    expectedStdout: string;
    endsAt: number;
    leaderboard: Array<{ name: string; solved: boolean; elapsedMs: number }>;
  } | null>(null);
  const [raceTickNow, setRaceTickNow] = useState(Date.now());
  const [raceSolvedMs, setRaceSolvedMs] = useState<number | null>(null);

  useEffect(() => {
    if (!raceState?.active) return;
    const t = window.setInterval(() => setRaceTickNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, [raceState?.active]);

  // Student workspace state
  const [studentLang, setStudentLang] = useState<LanguageId>('c');
  const [studentCode, setStudentCode] = useState('');
  const [studentHtml, setStudentHtml] = useState('');
  const [studentCss, setStudentCss] = useState('');
  const [studentJs, setStudentJs] = useState('');
  const [studentWebSub, setStudentWebSub] = useState<'html' | 'css' | 'js'>('html');
  const [studentStdin, setStudentStdin] = useState('');
  const [studentHistory, setStudentHistory] = useState<RunHistoryItem[]>([]);
  const [showStdin, setShowStdin] = useState(false);
  const [broadcastNotice, setBroadcastNotice] = useState(false);
  const [syncedDebug, setSyncedDebug] = useState<{
    language: LanguageId;
    code: string;
    trace: DebugTraceResult;
    stepIndex: number;
  } | null>(null);
  const {
    isDebugMode: isStudentDebugging,
    isAttaching: isStudentAttaching,
    trace: studentDebugTrace,
    stepIndex: studentDebugStepIdx,
    startDebug: startStudentDebug,
    stopDebug: stopStudentDebug,
  } = useDebugStore();
  const [teacherMobileTab, setTeacherMobileTab] = useState<'code' | 'students'>('students');
  const [studentSheetMode, setStudentSheetMode] = useState<'collapsed' | 'half' | 'full'>('collapsed');
  const [studentDragDy, setStudentDragDy] = useState<number | null>(null);
  const [viewport, setViewport] = useState(() => ({
    w: typeof window !== 'undefined' ? window.innerWidth : 1024,
    h: typeof window !== 'undefined' ? window.visualViewport?.height ?? window.innerHeight : 768,
    fullH: typeof window !== 'undefined' ? window.innerHeight : 768,
  }));

  useEffect(() => {
    const update = () => {
      setViewport({
        w: window.innerWidth,
        h: window.visualViewport?.height ?? window.innerHeight,
        fullH: window.innerHeight,
      });
    };
    window.addEventListener('resize', update);
    window.visualViewport?.addEventListener('resize', update);
    return () => {
      window.removeEventListener('resize', update);
      window.visualViewport?.removeEventListener('resize', update);
    };
  }, []);

  const isMobilePortrait = viewport.w < 768 && viewport.fullH >= viewport.w;
  const keyboardOpen = isMobilePortrait && viewport.fullH - viewport.h > 130;

  const wsRef = useRef<WebSocket | null>(null);
  const studentEditorRef = useRef<CodeEditorHandle | null>(null);
  const { isRunning, runPhase, liveStdout, liveStderr, feedback, run } = useCodeRunner();

  const connectRoom = (code: string, opts?: { studentName?: string }) => {
    setRoomError(null);
    const teacherToken = localStorage.getItem(getTeacherTokenKey(code)) || undefined;
    let studentMeta: { id?: string; name?: string } = {};
    try {
      const raw = localStorage.getItem(getStudentMetaKey(code));
      if (raw) studentMeta = JSON.parse(raw);
    } catch {
      // ignore
    }

    const finalStudentName = opts?.studentName || studentMeta.name;
    if (!teacherToken && !finalStudentName) {
      setNeedsStudentName(true);
      return;
    }
    setNeedsStudentName(false);

    if (wsRef.current) {
      wsRef.current.close();
    }

    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(`${proto}//${window.location.host}/ws/room`);
    wsRef.current = ws;

    ws.onopen = () => {
      ws.send(
        JSON.stringify({
          type: 'join_room',
          roomCode: code,
          teacherToken,
          authToken: accessToken || undefined,
          participantId: studentMeta.id,
          name: finalStudentName,
        })
      );
    };

    ws.onmessage = (ev) => {
      try {
        const msg = JSON.parse(ev.data);
        if (msg.type === 'room_error') {
          setRoomError(msg.message || 'Room unavailable.');
          return;
        }
        if (msg.type === 'room_joined') {
          setRole(msg.role);
          setRoom(msg.room);
          if (msg.role === 'teacher') {
            setParticipants(msg.participants || []);
            setTeacherLang(msg.room.language);
            setTeacherCode(msg.room.starterCode);
            setTeacherHtml(msg.room.htmlCode || '');
            setTeacherCss(msg.room.cssCode || '');
            setTeacherJs(msg.room.jsCode || '');
          } else {
            localStorage.setItem(
              getStudentMetaKey(code),
              JSON.stringify({ id: msg.participantId, name: finalStudentName })
            );
            setStudentLang(msg.room.language);
            setStudentCode(msg.room.starterCode);
            setStudentHtml(msg.room.htmlCode || '');
            setStudentCss(msg.room.cssCode || '');
            setStudentJs(msg.room.jsCode || '');
            upsertRoomTab({
              roomCode: code,
              language: msg.room.language,
              code: msg.room.starterCode,
              htmlCode: msg.room.htmlCode,
              cssCode: msg.room.cssCode,
              jsCode: msg.room.jsCode,
            });
          }
        } else if (msg.type === 'participants_updated') {
          setParticipants(msg.participants || []);
        } else if (msg.type === 'code_broadcast') {
          setRoom((prev) =>
            prev
              ? {
                  ...prev,
                  language: msg.language,
                  starterCode: msg.starterCode,
                  htmlCode: msg.htmlCode,
                  cssCode: msg.cssCode,
                  jsCode: msg.jsCode,
                }
              : prev
          );
          setStudentLang(msg.language);
          setStudentCode(msg.starterCode);
          setStudentHtml(msg.htmlCode || '');
          setStudentCss(msg.cssCode || '');
          setStudentJs(msg.jsCode || '');
          upsertRoomTab({
            roomCode: code,
            language: msg.language,
            code: msg.starterCode,
            htmlCode: msg.htmlCode,
            cssCode: msg.cssCode,
            jsCode: msg.jsCode,
          });
          setBroadcastNotice(true);
          setTimeout(() => setBroadcastNotice(false), 3000);
        } else if (msg.type === 'debug_broadcast') {
          if (msg.debugTrace) {
            setSyncedDebug({
              language: msg.language,
              code: msg.code,
              trace: msg.debugTrace,
              stepIndex: typeof msg.stepIndex === 'number' ? msg.stepIndex : 0,
            });
            setStudentCode(msg.code || '');
            setStudentLang(msg.language || 'c');
            if (isMobilePortrait) setStudentSheetMode('half');
          } else {
            setSyncedDebug(null);
          }
        } else if (msg.type === 'mirror_update') {
          setMirrorState(
            msg.enabled
              ? {
                  enabled: true,
                  code: msg.code || '',
                  language: msg.language || 'c',
                  cursorLine: msg.cursorLine || 1,
                }
              : null
          );
          if (msg.enabled) setShowStudentMirror(true);
        } else if (msg.type === 'race_update') {
          setRaceState(msg.race || null);
          if (!msg.race?.active) setRaceSolvedMs(null);
        } else if (msg.type === 'room_closed') {
          setRoomError('This classroom session has ended by the teacher.');
          setRoom(null);
        }
      } catch {
        // ignore
      }
    };
  };

  useEffect(() => {
    if (normalizedCode) {
      connectRoom(normalizedCode);
    }
    return () => {
      wsRef.current?.close();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [normalizedCode]);

  const handleCreateRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateError(null);
    if (!user) {
      setShowAuthModal(true);
      return;
    }
    setCreating(true);
    try {
      const meta = LANGUAGES[createLang];
      const res = await fetch('/api/rooms', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders() },
        credentials: 'include',
        body: JSON.stringify({
          title: createTitle.trim() || 'Live Coding Session',
          teacherName: teacherName.trim() || user.name,
          language: createLang,
          starterCode: meta.starterCode,
          htmlCode: meta.starterHtml || '',
          cssCode: meta.starterCss || '',
          jsCode: meta.starterJs || '',
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setCreateError(data.error || 'Only teachers or admins can create rooms.');
        return;
      }
      if (data.code && data.teacherToken) {
        localStorage.setItem(getTeacherTokenKey(data.code), data.teacherToken);
        navigate(`/room/${data.code}`);
      }
    } finally {
      setCreating(false);
    }
  };

  const handleJoinSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = joinCodeInput.toUpperCase().trim();
    if (!cleaned) return;
    if (studentNameInput.trim()) {
      localStorage.setItem(
        getStudentMetaKey(cleaned),
        JSON.stringify({ name: studentNameInput.trim() })
      );
    }
    navigate(`/room/${cleaned}`);
  };

  const handleTeacherBroadcast = () => {
    if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) return;
    wsRef.current.send(
      JSON.stringify({
        type: 'teacher_broadcast',
        language: teacherLang,
        starterCode: teacherCode,
        htmlCode: teacherHtml,
        cssCode: teacherCss,
        jsCode: teacherJs,
      })
    );
    setBroadcastFlash(true);
    setTimeout(() => setBroadcastFlash(false), 1400);
  };

  const sendTeacherDebugStep = (nextTrace: DebugTraceResult | null, nextStep: number) => {
    if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) return;
    wsRef.current.send(
      JSON.stringify({
        type: 'teacher_debug_broadcast',
        language: teacherLang,
        code: teacherCode,
        debugTrace: nextTrace,
        stepIndex: nextStep,
      })
    );
  };

  const handleTeacherDebugToggle = async () => {
    if (teacherDebugTrace) {
      setTeacherDebugTrace(null);
      setTeacherDebugStep(0);
      sendTeacherDebugStep(null, 0);
      return;
    }
    if (LANGUAGES[teacherLang]?.isWebPreview) return;
    setTeacherTracing(true);
    try {
      const res = await fetch('/api/debug/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          language: teacherLang,
          code: teacherCode,
          stdin: '',
        }),
      });
      const data = await res.json();
      if (data.steps) {
        setTeacherDebugTrace(data);
        setTeacherDebugStep(0);
        setTeacherMobileTab('code');
        sendTeacherDebugStep(data, 0);
      }
    } finally {
      setTeacherTracing(false);
    }
  };

  const handleCloseRoom = async () => {
    if (!normalizedCode) return;
    await fetch(`/api/rooms/${normalizedCode}`, {
      method: 'DELETE',
      headers: authHeaders(),
      credentials: 'include',
    });
    wsRef.current?.send(JSON.stringify({ type: 'close_room' }));
    navigate('/room');
  };

  const handleStudentRun = async () => {
    if (LANGUAGES[studentLang]?.isWebPreview) {
      if (isMobilePortrait) {
        setStudentSheetMode((m) => (m === 'collapsed' ? 'half' : 'collapsed'));
      }
      return;
    }
    if (isMobilePortrait && studentSheetMode === 'collapsed') {
      setStudentSheetMode('half');
    }
    const item = await run({
      language: studentLang,
      code: studentCode,
      stdin: studentStdin,
      onDone: (res) => setStudentHistory((prev) => [res, ...prev].slice(0, 10)),
    });

    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(
        JSON.stringify({
          type: 'student_run_report',
          code: studentCode,
          stdout: item.stdout,
          stderr: item.stderr,
          exitCode: item.exitCode,
          execTimeMs: item.execTimeMs,
        })
      );
      if (raceState?.active && item.exitCode === 0) {
        const expected = raceState.expectedStdout.trim();
        const actual = item.stdout.trim();
        const solved = !expected || actual === expected;
        wsRef.current.send(
          JSON.stringify({
            type: 'student_race_submit',
            solved,
            stdout: item.stdout,
            exitCode: item.exitCode,
          })
        );
        if (solved && raceSolvedMs === null) {
          setRaceSolvedMs(Math.max(1000, raceState.endsAt - Date.now()));
        }
      }
    }
  };

  // Lobby View (/room)
  if (!normalizedCode) {
    return (
      <div className="min-h-screen flex flex-col animate-bc-fade" style={{ backgroundColor: 'var(--bc-bg)' }}>
        <WorldSwitcher activeWorld="compiler" onOpenAuth={() => setShowAuthModal(true)} />

        <main className="flex-1 max-w-4xl w-full mx-auto px-3 sm:px-6 py-6 sm:py-10 pb-24 md:pb-12 grid md:grid-cols-2 gap-4 sm:gap-6 items-start">
          {/* Create Room */}
          <form
            onSubmit={handleCreateRoom}
            className="rounded-2xl border p-5 sm:p-6 space-y-4 shadow-sm"
            style={{ backgroundColor: 'var(--bc-surface)', borderColor: 'var(--bc-border)' }}
          >
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-base font-semibold">
                <Radio className="w-4 h-4 text-[#4F46E5]" strokeWidth={1.5} />
                <span>Create Teacher Room</span>
              </div>
              <p className="text-xs" style={{ color: 'var(--bc-text-secondary)' }}>
                Get a 6-char join code, push starter code to the class, and see every student&apos;s output live. No LMS.
              </p>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium" style={{ color: 'var(--bc-text-secondary)' }}>
                Session Title
              </label>
              <input
                value={createTitle}
                onChange={(e) => setCreateTitle(e.target.value)}
                className="w-full px-3 py-2 rounded-lg text-sm border outline-none"
                style={{
                  backgroundColor: 'var(--bc-bg)',
                  borderColor: 'var(--bc-border-strong)',
                  color: 'var(--bc-text)',
                }}
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium" style={{ color: 'var(--bc-text-secondary)' }}>
                Your Name
              </label>
              <input
                value={teacherName}
                onChange={(e) => setTeacherName(e.target.value)}
                className="w-full px-3 py-2 rounded-lg text-sm border outline-none"
                style={{
                  backgroundColor: 'var(--bc-bg)',
                  borderColor: 'var(--bc-border-strong)',
                  color: 'var(--bc-text)',
                }}
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium" style={{ color: 'var(--bc-text-secondary)' }}>
                Starting Language
              </label>
              <div className="grid grid-cols-3 gap-1.5">
                {LANGUAGE_LIST.map((l) => (
                  <button
                    key={l.id}
                    type="button"
                    onClick={() => setCreateLang(l.id)}
                    className="py-1.5 px-2 rounded-lg text-xs font-medium border"
                    style={{
                      borderColor: createLang === l.id ? 'var(--bc-primary)' : 'var(--bc-border)',
                      backgroundColor: createLang === l.id ? 'rgba(79,70,229,0.15)' : 'var(--bc-bg)',
                    }}
                  >
                    {l.shortLabel}
                  </button>
                ))}
              </div>
            </div>

            {createError && (
              <p className="text-xs text-[#F87171] m-0">{createError}</p>
            )}

            <button
              type="submit"
              disabled={creating}
              className="w-full py-2.5 rounded-lg text-sm font-semibold text-white active:scale-[0.99] transition-transform"
              style={{ backgroundColor: 'var(--bc-primary)' }}
            >
              {creating
                ? 'Creating Room...'
                : !user
                  ? 'Sign In as Teacher to Create Room'
                  : 'Create Room & Get Code'}
            </button>
          </form>

          {/* Join Room */}
          <form
            onSubmit={handleJoinSubmit}
            className="rounded-2xl border p-5 sm:p-6 space-y-4 shadow-sm"
            style={{ backgroundColor: 'var(--bc-surface)', borderColor: 'var(--bc-border)' }}
          >
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-base font-semibold">
                <Users className="w-4 h-4 text-[#34D399]" strokeWidth={1.5} />
                <span>Join as Student</span>
              </div>
              <p className="text-xs" style={{ color: 'var(--bc-text-secondary)' }}>
                Type the 6-char room code shared by your teacher (e.g. <span className="font-mono-code">BOX-7K2M</span>).
              </p>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium" style={{ color: 'var(--bc-text-secondary)' }}>
                Room Code
              </label>
              <input
                value={joinCodeInput}
                onChange={(e) => setJoinCodeInput(e.target.value.toUpperCase())}
                placeholder="BOX-7K2M"
                required
                className="w-full px-3 py-2 rounded-lg text-sm font-mono-code uppercase border outline-none"
                style={{
                  backgroundColor: 'var(--bc-bg)',
                  borderColor: 'var(--bc-border-strong)',
                  color: 'var(--bc-text)',
                }}
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium" style={{ color: 'var(--bc-text-secondary)' }}>
                Your Name
              </label>
              <input
                value={studentNameInput}
                onChange={(e) => setStudentNameInput(e.target.value)}
                placeholder="e.g. Aarav"
                required
                className="w-full px-3 py-2 rounded-lg text-sm border outline-none"
                style={{
                  backgroundColor: 'var(--bc-bg)',
                  borderColor: 'var(--bc-border-strong)',
                  color: 'var(--bc-text)',
                }}
              />
            </div>

            <button
              type="submit"
              className="w-full py-2.5 rounded-lg text-sm font-semibold border"
              style={{
                backgroundColor: 'var(--bc-surface-elevated)',
                borderColor: 'var(--bc-border-strong)',
                color: 'var(--bc-text)',
              }}
            >
              Join Classroom
            </button>
          </form>
        </main>
        {showAuthModal && (
          <AuthModal
            defaultRole="teacher"
            onClose={() => setShowAuthModal(false)}
            subtitle="Sign in as a Teacher or Admin to create and manage live coding rooms."
          />
        )}
        <MobileTabBar active="explore" />
      </div>
    );
  }

  // Prompt student name if arriving directly at /room/BOX-XXXX
  if (needsStudentName) {
    return (
      <div
        className="min-h-screen flex items-center justify-center p-4 animate-bc-fade"
        style={{ backgroundColor: 'var(--bc-bg)' }}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!studentNameInput.trim()) return;
            connectRoom(normalizedCode, { studentName: studentNameInput.trim() });
          }}
          className="w-full max-w-sm rounded-[12px] border p-6 space-y-4"
          style={{ backgroundColor: 'var(--bc-surface)', borderColor: 'var(--bc-border)' }}
        >
          <div className="space-y-1">
            <span className="font-mono-code text-xs px-2 py-0.5 rounded bg-[#4F46E5]/15 text-[#818CF8]">
              {normalizedCode}
            </span>
            <h1 className="text-base font-semibold pt-1">Join Classroom</h1>
            <p className="text-xs" style={{ color: 'var(--bc-text-secondary)' }}>
              Enter your name so your teacher can see your run results.
            </p>
          </div>
          <input
            autoFocus
            value={studentNameInput}
            onChange={(e) => setStudentNameInput(e.target.value)}
            placeholder="Your name (e.g. Priya)"
            required
            className="w-full px-3 py-2 rounded-lg text-sm border outline-none"
            style={{
              backgroundColor: 'var(--bc-bg)',
              borderColor: 'var(--bc-border-strong)',
              color: 'var(--bc-text)',
            }}
          />
          <button
            type="submit"
            className="w-full py-2.5 rounded-lg text-sm font-semibold text-white"
            style={{ backgroundColor: 'var(--bc-primary)' }}
          >
            Enter Room
          </button>
        </form>
      </div>
    );
  }

  if (roomError) {
    return (
      <div
        className="min-h-screen flex flex-col items-center justify-center p-6 text-center gap-4"
        style={{ backgroundColor: 'var(--bc-bg)' }}
      >
        <AlertCircle className="w-8 h-8 text-[#F87171]" strokeWidth={1.5} />
        <p className="text-sm font-medium">{roomError}</p>
        <Link
          to="/room"
          className="px-4 py-2 rounded-lg text-xs font-semibold text-white"
          style={{ backgroundColor: 'var(--bc-primary)' }}
        >
          Back to Teacher Mode
        </Link>
      </div>
    );
  }

  if (!room || !role) {
    return (
      <div
        className="min-h-screen flex items-center justify-center text-xs"
        style={{ backgroundColor: 'var(--bc-bg)', color: 'var(--bc-text-secondary)' }}
      >
        Connecting to room {normalizedCode}...
      </div>
    );
  }

  // TEACHER LIVE DASHBOARD
  if (role === 'teacher') {
    const ranCount = participants.filter((p) => p.has_run).length;
    const stuckCount = participants.length - ranCount;
    const selectedStudent = participants.find((p) => p.id === selectedStudentId) || participants[0];
    const isTeacherWeb = LANGUAGES[teacherLang]?.isWebPreview;

    return (
      <div className="h-[100dvh] flex flex-col overflow-hidden animate-bc-fade" style={{ backgroundColor: 'var(--bc-bg)' }}>
        <header
          className="h-13 px-3 sm:px-4 border-b flex items-center justify-between gap-2 shrink-0"
          style={{ backgroundColor: 'var(--bc-surface)', borderColor: 'var(--bc-border)' }}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <Link
              to="/"
              className="w-7 h-7 rounded-lg flex items-center justify-center text-white shrink-0"
              style={{ backgroundColor: 'var(--bc-primary)' }}
            >
              <Play className="w-3.5 h-3.5" strokeWidth={1.8} />
            </Link>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-sm font-semibold truncate">{room.title}</span>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(room.code);
                    setCopiedCode(true);
                    setTimeout(() => setCopiedCode(false), 1500);
                  }}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md font-mono-code text-xs font-semibold bg-[#4F46E5]/15 text-[#818CF8]"
                  title="Copy join code"
                >
                  {room.code}
                  {copiedCode ? <Check className="w-3 h-3 text-[#34D399]" /> : <Copy className="w-3 h-3" />}
                </button>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                const next = !mirrorEnabled;
                setMirrorEnabled(next);
                wsRef.current?.send(
                  JSON.stringify({
                    type: 'teacher_mirror_update',
                    enabled: next,
                    code: teacherCode,
                    language: teacherLang,
                    cursorLine: teacherCursorLine,
                  })
                );
              }}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold border active:scale-95 transition-transform"
              style={{
                borderColor: mirrorEnabled ? '#818CF8' : 'var(--bc-border-strong)',
                backgroundColor: mirrorEnabled ? 'rgba(129,140,248,0.16)' : 'var(--bc-bg)',
                color: mirrorEnabled ? '#A5B4FC' : 'var(--bc-text)',
              }}
              title="Mirror your live cursor & code to students"
            >
              <Monitor className="w-3.5 h-3.5" strokeWidth={1.6} />
              <span className="hidden sm:inline">{mirrorEnabled ? 'Mirroring' : 'Mirror'}</span>
            </button>

            <button
              type="button"
              onClick={() => setShowRaceBuilder((v) => !v)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold border active:scale-95 transition-transform"
              style={{
                borderColor: raceState?.active ? '#FBBF24' : 'var(--bc-border-strong)',
                backgroundColor: raceState?.active ? 'rgba(251,191,36,0.14)' : 'var(--bc-bg)',
                color: raceState?.active ? '#FBBF24' : 'var(--bc-text)',
              }}
              title="Timed Code Race & Leaderboard"
            >
              <Trophy className="w-3.5 h-3.5" strokeWidth={1.6} />
              <span className="hidden sm:inline">{raceState?.active ? 'Race Live' : 'Race'}</span>
            </button>

            {!isTeacherWeb && (
              <button
                type="button"
                onClick={handleTeacherDebugToggle}
                disabled={teacherTracing}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold border active:scale-95 transition-transform"
                style={{
                  borderColor: teacherDebugTrace ? '#10B981' : 'var(--bc-border-strong)',
                  backgroundColor: teacherDebugTrace ? 'rgba(16,185,129,0.16)' : 'var(--bc-bg)',
                  color: teacherDebugTrace ? '#34D399' : 'var(--bc-text)',
                }}
                title="Live-step debug trace to all students"
              >
                <Bug className="w-3.5 h-3.5" strokeWidth={1.6} />
                <span className="hidden sm:inline">
                  {teacherTracing ? 'Tracing...' : teacherDebugTrace ? 'Stop Debug' : 'Live Debug'}
                </span>
              </button>
            )}
            <button
              type="button"
              onClick={handleTeacherBroadcast}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-white active:scale-95 transition-transform"
              style={{ backgroundColor: broadcastFlash ? '#059669' : 'var(--bc-primary)' }}
            >
              <Send className="w-3.5 h-3.5" strokeWidth={1.5} />
              <span className="hidden xs:inline sm:inline">
                {broadcastFlash ? 'Pushed!' : 'Broadcast'}
              </span>
            </button>
            <button
              type="button"
              onClick={handleCloseRoom}
              className="px-2.5 py-1.5 rounded-lg text-xs border"
              style={{ borderColor: 'var(--bc-border-strong)', color: 'var(--bc-error)' }}
            >
              End
            </button>
          </div>
        </header>

        {/* Mobile/Tablet Segmented Switcher for Teacher Dashboard */}
        <div
          className="lg:hidden grid grid-cols-2 p-1.5 gap-1.5 border-b shrink-0"
          style={{ backgroundColor: 'var(--bc-surface)', borderColor: 'var(--bc-border)' }}
        >
          <button
            type="button"
            onClick={() => setTeacherMobileTab('students')}
            className="py-2 rounded-lg text-xs font-semibold transition-colors"
            style={{
              backgroundColor:
                teacherMobileTab === 'students' ? 'var(--bc-primary)' : 'var(--bc-bg)',
              color: teacherMobileTab === 'students' ? '#fff' : 'var(--bc-text-secondary)',
            }}
          >
            Live Students ({participants.length})
          </button>
          <button
            type="button"
            onClick={() => setTeacherMobileTab('code')}
            className="py-2 rounded-lg text-xs font-semibold transition-colors"
            style={{
              backgroundColor:
                teacherMobileTab === 'code' ? 'var(--bc-primary)' : 'var(--bc-bg)',
              color: teacherMobileTab === 'code' ? '#fff' : 'var(--bc-text-secondary)',
            }}
          >
            Assign Starter Code
          </button>
        </div>

        <div className="flex-1 min-h-0 flex flex-col lg:flex-row">
          {/* Left: Assign / Broadcast Starter Code */}
          <div
            className={`${
              teacherMobileTab === 'code' ? 'flex-1' : 'hidden'
            } lg:flex lg:w-1/2 flex-col lg:border-r min-h-0`}
            style={{ borderColor: 'var(--bc-border)' }}
          >
            <div
              className="px-3 py-2 border-b flex flex-wrap items-center justify-between gap-2 shrink-0"
              style={{ backgroundColor: 'var(--bc-surface)', borderColor: 'var(--bc-border)' }}
            >
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                {LANGUAGE_LIST.map((l) => (
                  <button
                    key={l.id}
                    type="button"
                    onClick={() => {
                      setTeacherLang(l.id);
                      setTeacherCode(l.starterCode);
                      if (l.starterHtml !== undefined) setTeacherHtml(l.starterHtml);
                      if (l.starterCss !== undefined) setTeacherCss(l.starterCss);
                      if (l.starterJs !== undefined) setTeacherJs(l.starterJs);
                    }}
                    className="px-2 py-1 rounded text-xs font-medium shrink-0"
                    style={{
                      backgroundColor: teacherLang === l.id ? 'var(--bc-primary)' : 'transparent',
                      color: teacherLang === l.id ? '#fff' : 'var(--bc-text-secondary)',
                    }}
                  >
                    {l.shortLabel}
                  </button>
                ))}
              </div>

              <select
                value=""
                onChange={(e) => {
                  const tpl = STARTER_TEMPLATES.find((t) => t.id === e.target.value);
                  if (!tpl) return;
                  setTeacherLang(tpl.language);
                  setTeacherCode(tpl.code);
                  setTeacherHtml(tpl.htmlCode || '');
                  setTeacherCss(tpl.cssCode || '');
                  setTeacherJs(tpl.jsCode || '');
                }}
                className="px-2 py-1 rounded text-xs border outline-none"
                style={{
                  backgroundColor: 'var(--bc-bg)',
                  borderColor: 'var(--bc-border)',
                  color: 'var(--bc-text)',
                }}
              >
                <option value="">Load Starter Template...</option>
                {STARTER_TEMPLATES.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.title}
                  </option>
                ))}
              </select>
            </div>

            {isTeacherWeb && (
              <div
                className="flex items-center gap-1 px-3 py-1 border-b shrink-0"
                style={{ backgroundColor: 'var(--bc-surface)', borderColor: 'var(--bc-border)' }}
              >
                {(['html', 'css', 'js'] as const).map((sub) => (
                  <button
                    key={sub}
                    type="button"
                    onClick={() => setTeacherWebSub(sub)}
                    className="px-2 py-0.5 rounded text-xs font-mono-code uppercase"
                    style={{
                      backgroundColor: teacherWebSub === sub ? 'var(--bc-primary)' : 'transparent',
                      color: teacherWebSub === sub ? '#fff' : 'var(--bc-text-secondary)',
                    }}
                  >
                    {sub}
                  </button>
                ))}
              </div>
            )}

            {teacherDebugTrace && teacherDebugTrace.steps.length > 0 && (
              <div
                className="px-3 py-2 border-b flex flex-wrap items-center justify-between gap-2 text-xs shrink-0"
                style={{
                  backgroundColor: 'rgba(16, 185, 129, 0.10)',
                  borderColor: 'var(--bc-border)',
                }}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span className="font-semibold text-[#34D399] shrink-0">Live Class Debug</span>
                  <span className="truncate" style={{ color: 'var(--bc-text-secondary)' }}>
                    {teacherDebugTrace.steps[teacherDebugStep]?.explanation}
                  </span>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    disabled={teacherDebugStep <= 0}
                    onClick={() => {
                      const next = Math.max(0, teacherDebugStep - 1);
                      setTeacherDebugStep(next);
                      sendTeacherDebugStep(teacherDebugTrace, next);
                    }}
                    className="p-1 rounded border disabled:opacity-35"
                    style={{ borderColor: 'var(--bc-border-strong)' }}
                  >
                    <SkipBack className="w-3.5 h-3.5" />
                  </button>
                  <span className="font-mono-code tabular-nums">
                    {teacherDebugStep + 1}/{teacherDebugTrace.steps.length}
                  </span>
                  <button
                    type="button"
                    disabled={teacherDebugStep >= teacherDebugTrace.steps.length - 1}
                    onClick={() => {
                      const next = Math.min(teacherDebugTrace.steps.length - 1, teacherDebugStep + 1);
                      setTeacherDebugStep(next);
                      sendTeacherDebugStep(teacherDebugTrace, next);
                    }}
                    className="p-1 rounded border disabled:opacity-35"
                    style={{ borderColor: 'var(--bc-border-strong)' }}
                  >
                    <SkipForward className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}

            <div className="flex-1 min-h-0">
              <CodeEditor
                value={
                  isTeacherWeb
                    ? teacherWebSub === 'html'
                      ? teacherHtml
                      : teacherWebSub === 'css'
                        ? teacherCss
                        : teacherJs
                    : teacherCode
                }
                language={
                  isTeacherWeb
                    ? teacherWebSub === 'html'
                      ? 'html-only'
                      : teacherWebSub === 'css'
                        ? 'css'
                        : 'js'
                    : teacherLang
                }
                theme={resolvedTheme}
                fontSize={fontSize}
                debugLine={
                  !isTeacherWeb && teacherDebugTrace
                    ? teacherDebugTrace.steps[teacherDebugStep]?.line ?? null
                    : null
                }
                inlineValues={
                  !isTeacherWeb && teacherDebugTrace
                    ? toInlineMap(teacherDebugTrace.steps[teacherDebugStep]?.variables)
                    : undefined
                }
                onCursorChange={(pos) => {
                  setTeacherCursorLine(pos.line);
                  if (mirrorEnabled && wsRef.current?.readyState === WebSocket.OPEN) {
                    wsRef.current.send(
                      JSON.stringify({
                        type: 'teacher_mirror_update',
                        enabled: true,
                        code: teacherCode,
                        language: teacherLang,
                        cursorLine: pos.line,
                      })
                    );
                  }
                }}
                onChange={(val) => {
                  if (isTeacherWeb) {
                    if (teacherWebSub === 'html') setTeacherHtml(val);
                    else if (teacherWebSub === 'css') setTeacherCss(val);
                    else setTeacherJs(val);
                  } else {
                    setTeacherCode(val);
                    if (mirrorEnabled && wsRef.current?.readyState === WebSocket.OPEN) {
                      wsRef.current.send(
                        JSON.stringify({
                          type: 'teacher_mirror_update',
                          enabled: true,
                          code: val,
                          language: teacherLang,
                          cursorLine: teacherCursorLine,
                        })
                      );
                    }
                  }
                }}
              />
            </div>
          </div>

          {/* Right: Live Student Visibility Dashboard */}
          <div
            className={`${
              teacherMobileTab === 'students' ? 'flex-1' : 'hidden'
            } lg:flex lg:w-1/2 flex-col min-h-0`}
            style={{ backgroundColor: 'var(--bc-surface)' }}
          >
            {/* Teacher Race Builder & Leaderboard */}
            {showRaceBuilder && (
              <div
                className="p-3 border-b space-y-2 text-xs shrink-0"
                style={{ backgroundColor: 'var(--bc-bg)', borderColor: 'var(--bc-border)' }}
              >
                <div className="flex items-center justify-between font-semibold">
                  <span className="flex items-center gap-1.5 text-[#FBBF24]">
                    <Trophy className="w-3.5 h-3.5" />
                    Timed Code Race
                  </span>
                  <button type="button" onClick={() => setShowRaceBuilder(false)}>
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
                <input
                  value={racePromptInput}
                  onChange={(e) => setRacePromptInput(e.target.value)}
                  placeholder="Challenge prompt..."
                  className="w-full px-2.5 py-1.5 rounded border outline-none"
                  style={{
                    backgroundColor: 'var(--bc-surface)',
                    borderColor: 'var(--bc-border)',
                    color: 'var(--bc-text)',
                  }}
                />
                <div className="flex items-center gap-2">
                  <input
                    value={raceExpectedInput}
                    onChange={(e) => setRaceExpectedInput(e.target.value)}
                    placeholder="Expected stdout"
                    className="flex-1 px-2.5 py-1.5 rounded border font-mono-code outline-none"
                    style={{
                      backgroundColor: 'var(--bc-surface)',
                      borderColor: 'var(--bc-border)',
                      color: 'var(--bc-text)',
                    }}
                  />
                  <input
                    type="number"
                    min={1}
                    max={60}
                    value={raceMinutesInput}
                    onChange={(e) => setRaceMinutesInput(Number(e.target.value) || 5)}
                    className="w-16 px-2 py-1.5 rounded border font-mono-code text-center outline-none"
                    style={{
                      backgroundColor: 'var(--bc-surface)',
                      borderColor: 'var(--bc-border)',
                      color: 'var(--bc-text)',
                    }}
                  />
                  <span className="opacity-70">min</span>
                  {raceState?.active ? (
                    <button
                      type="button"
                      onClick={() =>
                        wsRef.current?.send(JSON.stringify({ type: 'teacher_end_race' }))
                      }
                      className="px-3 py-1.5 rounded bg-[#EF4444] text-white font-semibold"
                    >
                      End Race
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() =>
                        wsRef.current?.send(
                          JSON.stringify({
                            type: 'teacher_start_race',
                            prompt: racePromptInput,
                            expectedStdout: raceExpectedInput,
                            durationSec: raceMinutesInput * 60,
                          })
                        )
                      }
                      className="px-3 py-1.5 rounded bg-[#4F46E5] text-white font-semibold"
                    >
                      Start Race
                    </button>
                  )}
                </div>
                {raceState && raceState.leaderboard.length > 0 && (
                  <div className="space-y-1 pt-1">
                    <div className="text-[11px] font-semibold" style={{ color: 'var(--bc-text-secondary)' }}>
                      Leaderboard
                    </div>
                    {raceState.leaderboard.slice(0, 5).map((entry, idx) => (
                      <div key={entry.name} className="flex items-center justify-between font-mono-code text-[11px]">
                        <span>
                          #{idx + 1} {entry.name}
                        </span>
                        <span className="text-[#34D399]">
                          {Math.round(entry.elapsedMs / 1000)}s
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
            {/* Status Counters */}
            <div
              className="px-3 py-2.5 border-b flex items-center justify-between gap-2 text-xs shrink-0"
              style={{ borderColor: 'var(--bc-border)' }}
            >
              <div className="flex items-center gap-3">
                <span>
                  Joined: <strong>{participants.length}</strong>
                </span>
                <span className="text-[#34D399]">
                  Ran: <strong>{ranCount}</strong>
                </span>
                <span className="text-[#FBBF24]">
                  Not run yet: <strong>{stuckCount}</strong>
                </span>
              </div>
              <span className="text-[11px]" style={{ color: 'var(--bc-text-secondary)' }}>
                Join code: <strong className="font-mono-code">{room.code}</strong>
              </span>
            </div>

            {participants.length === 0 ? (
              <div
                className="flex-1 flex flex-col items-center justify-center p-6 text-center gap-2"
                style={{ color: 'var(--bc-text-secondary)' }}
              >
                <Users className="w-7 h-7 opacity-60" strokeWidth={1.5} />
                <p className="text-sm font-medium" style={{ color: 'var(--bc-text)' }}>
                  Waiting for students to join
                </p>
                <p className="text-xs max-w-xs">
                  Tell your class to open <span className="font-mono-code">/room</span> and enter code{' '}
                  <strong className="font-mono-code text-[#818CF8]">{room.code}</strong>.
                </p>
              </div>
            ) : (
              <div className="flex-1 min-h-0 flex flex-col sm:flex-row">
                {/* Student list */}
                <div
                  className="sm:w-56 border-b sm:border-b-0 sm:border-r overflow-y-auto shrink-0 divide-y"
                  style={{ borderColor: 'var(--bc-border)' }}
                >
                  {participants.map((p) => {
                    const active = selectedStudent?.id === p.id;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => setSelectedStudentId(p.id)}
                        className="w-full text-left px-3 py-2.5 flex items-center justify-between gap-2 transition-colors"
                        style={{
                          backgroundColor: active ? 'rgba(79,70,229,0.14)' : 'transparent',
                        }}
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-semibold truncate">{p.name}</div>
                          <div className="text-[11px]" style={{ color: 'var(--bc-text-secondary)' }}>
                            {!p.has_run
                              ? 'Not run yet'
                              : p.last_exit_code === 0
                                ? `Ran · ${p.last_exec_time_ms}ms`
                                : `Error · exit ${p.last_exit_code}`}
                          </div>
                        </div>
                        {!p.has_run ? (
                          <Clock className="w-3.5 h-3.5 text-[#FBBF24] shrink-0" strokeWidth={1.5} />
                        ) : p.last_exit_code === 0 ? (
                          <CheckCircle2 className="w-3.5 h-3.5 text-[#34D399] shrink-0" strokeWidth={1.5} />
                        ) : (
                          <XCircle className="w-3.5 h-3.5 text-[#F87171] shrink-0" strokeWidth={1.5} />
                        )}
                      </button>
                    );
                  })}
                </div>

                {/* Selected Student Output & Code */}
                <div className="flex-1 overflow-y-auto p-3 space-y-3 font-mono-code text-xs">
                  {selectedStudent && (
                    <>
                      <div className="flex items-center justify-between font-sans">
                        <span className="font-semibold text-sm">{selectedStudent.name}</span>
                        {selectedStudent.has_run ? (
                          <span
                            className="px-2 py-0.5 rounded-full text-[11px] font-mono-code"
                            style={{
                              backgroundColor:
                                selectedStudent.last_exit_code === 0
                                  ? 'rgba(52,211,153,0.14)'
                                  : 'rgba(248,113,113,0.14)',
                              color:
                                selectedStudent.last_exit_code === 0
                                  ? 'var(--bc-success)'
                                  : 'var(--bc-error)',
                            }}
                          >
                            Exit {selectedStudent.last_exit_code}
                          </span>
                        ) : (
                          <span className="text-xs text-[#FBBF24]">Waiting for first run</span>
                        )}
                      </div>

                      {selectedStudent.has_run ? (
                        <>
                          <div>
                            <div className="text-[11px] font-sans mb-1" style={{ color: 'var(--bc-text-secondary)' }}>
                              Output
                            </div>
                            <pre
                              className="p-2.5 rounded-lg border whitespace-pre-wrap break-words"
                              style={{ backgroundColor: 'var(--bc-bg)', borderColor: 'var(--bc-border)' }}
                            >
                              {selectedStudent.last_stdout || '(no stdout)'}
                            </pre>
                          </div>
                          {selectedStudent.last_stderr && (
                            <div>
                              <div className="text-[11px] font-sans mb-1 text-[#F87171]">Errors</div>
                              <pre
                                className="p-2.5 rounded-lg border whitespace-pre-wrap break-words text-[#F87171]"
                                style={{
                                  backgroundColor: 'rgba(248,113,113,0.08)',
                                  borderColor: 'rgba(248,113,113,0.25)',
                                }}
                              >
                                {selectedStudent.last_stderr}
                              </pre>
                            </div>
                          )}
                          <div>
                            <div className="text-[11px] font-sans mb-1" style={{ color: 'var(--bc-text-secondary)' }}>
                              Student Code
                            </div>
                            <pre
                              className="p-2.5 rounded-lg border whitespace-pre-wrap break-words"
                              style={{ backgroundColor: 'var(--bc-bg)', borderColor: 'var(--bc-border)' }}
                            >
                              {selectedStudent.last_code}
                            </pre>
                          </div>
                        </>
                      ) : (
                        <p className="font-sans text-xs" style={{ color: 'var(--bc-text-secondary)' }}>
                          This student joined the room and received your starter code, but hasn&apos;t clicked Run yet.
                        </p>
                      )}
                    </>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // STUDENT CLASSROOM VIEW
  const isStudentWeb = LANGUAGES[studentLang]?.isWebPreview;
  const latestStudentRun = studentHistory[0];
  const btnAnim =
    feedback === 'error'
      ? 'animate-bc-shake ring-2 ring-[#F87171]'
      : feedback === 'success'
        ? 'animate-bc-success'
        : '';

  const baseStudentSheetPx =
    studentSheetMode === 'full'
      ? viewport.h * 0.82
      : studentSheetMode === 'half'
        ? viewport.h * 0.44
        : 0;
  const clampedStudentSheetPx =
    studentDragDy !== null
      ? Math.max(120, Math.min(viewport.h * 0.88, baseStudentSheetPx - studentDragDy))
      : baseStudentSheetPx;

  return (
    <div
      className="flex flex-col overflow-hidden animate-bc-fade"
      style={{
        height: isMobilePortrait ? `${viewport.h}px` : '100dvh',
        backgroundColor: 'var(--bc-bg)',
      }}
    >
      <header
        className="h-12 px-3 border-b flex items-center justify-between gap-2 shrink-0"
        style={{ backgroundColor: 'var(--bc-surface)', borderColor: 'var(--bc-border)' }}
      >
        <div className="flex items-center gap-2 min-w-0">
          <Link
            to="/editor"
            className="w-7 h-7 rounded-lg flex items-center justify-center text-white shrink-0"
            style={{ backgroundColor: 'var(--bc-primary)' }}
          >
            <Play className="w-3.5 h-3.5" strokeWidth={1.8} />
          </Link>
          <span className="font-mono-code text-xs px-2 py-0.5 rounded bg-[#4F46E5]/15 text-[#818CF8]">
            {room.code}
          </span>
          <span className="text-xs sm:text-sm font-medium truncate">{room.title}</span>
          {broadcastNotice && (
            <span className="text-[11px] px-2 py-0.5 rounded-full bg-[#34D399]/15 text-[#34D399] shrink-0">
              Updated by Teacher
            </span>
          )}
        </div>

        {!isMobilePortrait && !isStudentWeb && (
          <div className="flex items-center gap-1.5">
            {mirrorState?.enabled && (
              <button
                type="button"
                onClick={() => setShowStudentMirror((v) => !v)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold border"
                style={{
                  borderColor: showStudentMirror ? '#818CF8' : 'var(--bc-border-strong)',
                  backgroundColor: showStudentMirror ? 'rgba(129,140,248,0.16)' : 'var(--bc-bg)',
                  color: showStudentMirror ? '#A5B4FC' : 'var(--bc-text)',
                }}
              >
                <Monitor className="w-3.5 h-3.5" />
                <span>Mirror</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                if (isStudentDebugging) {
                  stopStudentDebug();
                } else {
                  startStudentDebug({
                    tabId: `room-${room.code}`,
                    language: studentLang,
                    code: studentCode,
                    stdin: studentStdin,
                  });
                }
              }}
              disabled={isRunning || isStudentAttaching}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border active:scale-95 transition-transform"
              style={{
                borderColor: isStudentDebugging ? '#10B981' : 'var(--bc-border-strong)',
                backgroundColor: isStudentDebugging ? 'rgba(16,185,129,0.16)' : 'var(--bc-bg)',
                color: isStudentDebugging ? '#34D399' : 'var(--bc-text)',
              }}
            >
              <Bug className="w-3.5 h-3.5" strokeWidth={1.6} />
              <span>{isStudentAttaching ? 'Tracing' : isStudentDebugging ? 'Exit Debug' : 'Debug'}</span>
            </button>

            <button
              type="button"
              onClick={handleStudentRun}
              disabled={isRunning}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold text-white active:scale-95 transition-transform ${btnAnim}`}
              style={{ backgroundColor: 'var(--bc-primary)' }}
            >
              {isRunning ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" strokeWidth={1.8} />
              ) : (
                <Play className="w-3.5 h-3.5 fill-current" strokeWidth={1.5} />
              )}
              {isRunning ? (runPhase === 'compiling' ? 'Compiling' : 'Running') : 'Run'}
            </button>
          </div>
        )}
      </header>

      {/* Slim Student Timed Race Bar */}
      {raceState?.active && (
        <div
          className="px-3 py-1.5 border-b flex items-center justify-between gap-2 text-xs shrink-0"
          style={{
            backgroundColor: 'rgba(251, 191, 36, 0.10)',
            borderColor: 'rgba(251, 191, 36, 0.35)',
          }}
        >
          <div className="flex items-center gap-2 min-w-0">
            <Trophy className="w-3.5 h-3.5 text-[#FBBF24] shrink-0" />
            <span className="font-semibold truncate">{raceState.prompt}</span>
          </div>
          <div className="flex items-center gap-2 shrink-0 font-mono-code">
            {raceSolvedMs !== null ? (
              <span className="text-[#34D399] font-semibold">✅ Solved!</span>
            ) : (
              <span className="text-[#FBBF24]">
                {(() => {
                  const sec = Math.max(0, Math.floor((raceState.endsAt - raceTickNow) / 1000));
                  const m = Math.floor(sec / 60);
                  const s = sec % 60;
                  return `${m}:${String(s).padStart(2, '0')}`;
                })()}
              </span>
            )}
          </div>
        </div>
      )}

      {/* Slim Teacher Mirror Banner + Read-Only Preview */}
      {mirrorState?.enabled && showStudentMirror && (
        <div
          className="px-3 py-2 border-b text-xs space-y-1.5 shrink-0"
          style={{ backgroundColor: 'rgba(129,140,248,0.10)', borderColor: 'var(--bc-border)' }}
        >
          <div className="flex items-center justify-between">
            <span className="font-semibold text-[#A5B4FC] flex items-center gap-1.5">
              <Monitor className="w-3.5 h-3.5" />
              Teacher Mirror · Teacher is on line {mirrorState.cursorLine} · You&apos;re on line{' '}
              {studentCursorLine}
            </span>
            <button
              type="button"
              onClick={() => setShowStudentMirror(false)}
              className="text-[11px] opacity-75"
            >
              Hide
            </button>
          </div>
          <pre
            className="max-h-28 overflow-y-auto p-2 rounded border font-mono-code text-[11px] m-0 whitespace-pre-wrap"
            style={{ backgroundColor: 'var(--bc-bg)', borderColor: 'var(--bc-border)' }}
          >
            {mirrorState.code}
          </pre>
        </div>
      )}

      <div className="flex-1 min-h-0 relative flex flex-col md:flex-row">
        <div
          className={`flex-1 min-h-0 flex flex-col ${
            isMobilePortrait ? '' : 'md:w-[56%] md:border-r'
          }`}
          style={{ borderColor: 'var(--bc-border)' }}
        >
          {isStudentWeb && (
            <div
              className="flex items-center gap-1 px-3 py-1 border-b shrink-0"
              style={{ backgroundColor: 'var(--bc-surface)', borderColor: 'var(--bc-border)' }}
            >
              {(['html', 'css', 'js'] as const).map((sub) => (
                <button
                  key={sub}
                  type="button"
                  onClick={() => setStudentWebSub(sub)}
                  className="px-2 py-0.5 rounded text-xs font-mono-code uppercase"
                  style={{
                    backgroundColor: studentWebSub === sub ? 'var(--bc-primary)' : 'transparent',
                    color: studentWebSub === sub ? '#fff' : 'var(--bc-text-secondary)',
                  }}
                >
                  {sub}
                </button>
              ))}
            </div>
          )}

          <div className="flex-1 min-h-0">
            <CodeEditor
              ref={studentEditorRef}
              value={
                isStudentWeb
                  ? studentWebSub === 'html'
                    ? studentHtml
                    : studentWebSub === 'css'
                      ? studentCss
                      : studentJs
                  : studentCode
              }
              language={
                isStudentWeb
                  ? studentWebSub === 'html'
                    ? 'html-only'
                    : studentWebSub === 'css'
                      ? 'css'
                      : 'js'
                  : studentLang
              }
              theme={resolvedTheme}
              fontSize={fontSize}
              onCursorChange={(pos) => setStudentCursorLine(pos.line)}
              debugLine={
                !isStudentWeb
                  ? syncedDebug
                    ? syncedDebug.trace.steps[syncedDebug.stepIndex]?.line ?? null
                    : isStudentDebugging
                      ? studentDebugTrace?.steps[studentDebugStepIdx]?.line ?? null
                      : null
                  : null
              }
              inlineValues={
                !isStudentWeb
                  ? syncedDebug
                    ? toInlineMap(syncedDebug.trace.steps[syncedDebug.stepIndex]?.variables)
                    : isStudentDebugging
                      ? toInlineMap(studentDebugTrace?.steps[studentDebugStepIdx]?.variables)
                      : undefined
                  : undefined
              }
              onChange={(val) => {
                if (isStudentWeb) {
                  if (studentWebSub === 'html') setStudentHtml(val);
                  else if (studentWebSub === 'css') setStudentCss(val);
                  else setStudentJs(val);
                } else {
                  setStudentCode(val);
                }
              }}
              onRun={handleStudentRun}
            />
          </div>
          <div className="md:hidden">
            <SymbolBar
              onInsert={(sym) => studentEditorRef.current?.insertText(sym)}
              onUndo={() => studentEditorRef.current?.undo()}
              onRedo={() => studentEditorRef.current?.redo()}
            />
          </div>
        </div>

        {/* Desktop & Mobile Landscape Output / Debug */}
        {!isMobilePortrait && (
          <div className="md:w-[44%] min-h-0 flex flex-col">
            {isStudentWeb ? (
              <HtmlPreview htmlCode={studentHtml} cssCode={studentCss} jsCode={studentJs} />
            ) : syncedDebug ? (
              <div className="flex-1 min-h-0 flex flex-col" style={{ backgroundColor: 'var(--bc-surface)' }}>
                <div
                  className="px-3 py-2 border-b flex items-center justify-between text-xs shrink-0"
                  style={{ borderColor: 'var(--bc-border)', backgroundColor: 'rgba(16,185,129,0.10)' }}
                >
                  <span className="font-semibold text-[#34D399]">
                    Teacher Live Debug · Step {syncedDebug.stepIndex + 1}/{syncedDebug.trace.steps.length}
                  </span>
                  <button
                    type="button"
                    onClick={() => setSyncedDebug(null)}
                    className="p-1"
                    title="Dismiss teacher debug view"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
                <div className="px-3 py-2 border-b text-xs shrink-0" style={{ borderColor: 'var(--bc-border)' }}>
                  {syncedDebug.trace.steps[syncedDebug.stepIndex]?.explanation}
                </div>
                <div className="flex-1 min-h-0">
                  <DebugVisualizer
                    steps={syncedDebug.trace.steps}
                    stepIndex={syncedDebug.stepIndex}
                    code={syncedDebug.code}
                  />
                </div>
              </div>
            ) : isStudentDebugging ? (
              <DebugDock
                tabId={`room-${room.code}`}
                code={studentCode}
                language={studentLang}
                onJumpToLine={(line) => studentEditorRef.current?.jumpToLine(line)}
              />
            ) : (
              <OutputPanel
                history={studentHistory}
                isRunning={isRunning}
                runPhase={runPhase}
                liveStdout={liveStdout}
                liveStderr={liveStderr}
                stdin={studentStdin}
                onStdinChange={setStudentStdin}
                onRunWithInput={handleStudentRun}
                onJumpToLine={(line) => studentEditorRef.current?.jumpToLine(line)}
                showStdin={showStdin}
                onToggleStdin={(open) => setShowStdin((v) => open ?? !v)}
              />
            )}
          </div>
        )}

        {/* Mobile Portrait Backdrop + Bottom Sheet Output */}
        {isMobilePortrait && studentSheetMode !== 'collapsed' && (
          <>
            <div
              onClick={() => setStudentSheetMode('collapsed')}
              className="fixed inset-0 bottom-14 bg-black/45 z-20"
            />
            <div
              className={`fixed inset-x-0 z-30 border-t shadow-2xl ${
                studentDragDy === null ? 'bc-sheet-transition' : ''
              }`}
              style={{
                bottom: keyboardOpen ? '0px' : 'calc(58px + env(safe-area-inset-bottom, 0px))',
                height: `${clampedStudentSheetPx}px`,
                borderColor: 'var(--bc-border-strong)',
                borderTopLeftRadius: '24px',
                borderTopRightRadius: '24px',
              }}
            >
              {isStudentWeb ? (
                <div className="h-full flex flex-col overflow-hidden rounded-t-[24px]">
                  <div
                    className="flex items-center justify-between px-4 py-2.5 border-b shrink-0"
                    style={{
                      backgroundColor: 'var(--bc-surface)',
                      borderColor: 'var(--bc-border)',
                    }}
                  >
                    <span className="text-xs font-semibold">Live Preview</span>
                    <button
                      type="button"
                      onClick={() => setStudentSheetMode('collapsed')}
                      className="p-1"
                    >
                      <X className="w-4 h-4" strokeWidth={1.5} />
                    </button>
                  </div>
                  <div className="flex-1 min-h-0">
                    <HtmlPreview htmlCode={studentHtml} cssCode={studentCss} jsCode={studentJs} />
                  </div>
                </div>
              ) : syncedDebug ? (
                <div className="h-full flex flex-col overflow-hidden rounded-t-[24px]" style={{ backgroundColor: 'var(--bc-surface)' }}>
                  <div
                    className="flex items-center justify-between px-4 py-2.5 border-b shrink-0"
                    style={{ borderColor: 'var(--bc-border)', backgroundColor: 'rgba(16,185,129,0.10)' }}
                  >
                    <span className="text-xs font-semibold text-[#34D399]">
                      Teacher Live Debug · Step {syncedDebug.stepIndex + 1}/{syncedDebug.trace.steps.length}
                    </span>
                    <button type="button" onClick={() => setStudentSheetMode('collapsed')} className="p-1">
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                  <div className="px-3 py-2 border-b text-xs shrink-0" style={{ borderColor: 'var(--bc-border)' }}>
                    {syncedDebug.trace.steps[syncedDebug.stepIndex]?.explanation}
                  </div>
                  <div className="flex-1 min-h-0">
                    <DebugVisualizer
                      steps={syncedDebug.trace.steps}
                      stepIndex={syncedDebug.stepIndex}
                      code={syncedDebug.code}
                    />
                  </div>
                </div>
              ) : isStudentDebugging ? (
                <DebugDock
                  tabId={`room-${room.code}`}
                  code={studentCode}
                  language={studentLang}
                  isMobilePortrait
                  onJumpToLine={(line) => {
                    setStudentSheetMode('collapsed');
                    studentEditorRef.current?.jumpToLine(line);
                  }}
                  onCloseMobileSheet={() => setStudentSheetMode('collapsed')}
                />
              ) : (
                <OutputPanel
                  history={studentHistory}
                  isRunning={isRunning}
                  runPhase={runPhase}
                  liveStdout={liveStdout}
                  liveStderr={liveStderr}
                  stdin={studentStdin}
                  onStdinChange={setStudentStdin}
                  onRunWithInput={handleStudentRun}
                  onJumpToLine={(line) => {
                    setStudentSheetMode('collapsed');
                    studentEditorRef.current?.jumpToLine(line);
                  }}
                  showStdin={showStdin}
                  onToggleStdin={(open) => setShowStdin((v) => open ?? !v)}
                  isMobilePortrait
                  sheetMode={studentSheetMode}
                  onSheetModeChange={setStudentSheetMode}
                  onCloseMobileSheet={() => setStudentSheetMode('collapsed')}
                  onDragDelta={setStudentDragDy}
                />
              )}
            </div>
          </>
        )}
      </div>

      {/* Mobile Portrait Sticky Bottom Thumb Run Bar */}
      {isMobilePortrait && !keyboardOpen && (
        <div
          className="px-3 pt-2 pb-[calc(8px+env(safe-area-inset-bottom,0px))] border-t flex items-center justify-between gap-2 shrink-0 z-40"
          style={{
            backgroundColor: 'var(--bc-surface)',
            borderColor: 'var(--bc-border)',
          }}
        >
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() =>
                setStudentSheetMode((m) => (m === 'collapsed' ? 'half' : 'collapsed'))
              }
              className="h-10 px-3 rounded-xl border text-xs font-medium flex items-center gap-1.5 active:scale-95 transition-transform"
              style={{
                borderColor: 'var(--bc-border-strong)',
                backgroundColor: 'var(--bc-bg)',
              }}
            >
              {isStudentWeb ? (
                <Eye className="w-3.5 h-3.5 text-[#34D399]" strokeWidth={1.6} />
              ) : (
                <Terminal
                  className="w-3.5 h-3.5"
                  strokeWidth={1.6}
                  style={{
                    color: latestStudentRun
                      ? latestStudentRun.exitCode === 0
                        ? 'var(--bc-success)'
                        : 'var(--bc-error)'
                      : 'var(--bc-text-secondary)',
                  }}
                />
              )}
              <span>
                {isStudentWeb
                  ? studentSheetMode === 'collapsed'
                    ? 'Preview'
                    : 'Hide'
                  : studentSheetMode === 'collapsed'
                    ? `Output${studentHistory.length ? ` (${studentHistory.length})` : ''}`
                    : 'Hide'}
              </span>
            </button>

            {!isStudentWeb && (
              <button
                type="button"
                onClick={() => {
                  setShowStdin((v) => !v);
                  if (studentSheetMode === 'collapsed') setStudentSheetMode('half');
                }}
                className="h-10 px-2.5 rounded-xl border text-xs font-medium flex items-center gap-1 active:scale-95 transition-transform"
                style={{
                  borderColor:
                    showStdin || studentStdin.trim() ? 'var(--bc-primary)' : 'var(--bc-border)',
                  backgroundColor: 'var(--bc-bg)',
                }}
              >
                <Keyboard className="w-3.5 h-3.5" strokeWidth={1.5} />
                <span>STDIN</span>
              </button>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {!isStudentWeb && (
              <button
                type="button"
                onClick={() => {
                  if (isStudentDebugging) {
                    stopStudentDebug();
                  } else {
                    setStudentSheetMode('half');
                    startStudentDebug({
                      tabId: `room-${room.code}`,
                      language: studentLang,
                      code: studentCode,
                      stdin: studentStdin,
                    });
                  }
                }}
                disabled={isRunning || isStudentAttaching}
                className="h-11 px-3 rounded-full border text-xs font-semibold flex items-center gap-1 active:scale-95 transition-transform"
                style={{
                  borderColor: isStudentDebugging ? '#10B981' : 'var(--bc-border-strong)',
                  backgroundColor: 'var(--bc-bg)',
                  color: '#34D399',
                }}
              >
                <Bug className="w-3.5 h-3.5" />
                <span>{isStudentDebugging ? 'Stop' : 'Debug'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={handleStudentRun}
              disabled={isRunning}
              className={`h-11 flex items-center gap-2 pl-2 pr-4 rounded-full text-sm font-semibold text-white active:scale-95 transition-transform disabled:opacity-60 ${btnAnim}`}
              style={{
                backgroundColor: feedback === 'success' ? '#059669' : 'var(--bc-primary)',
              }}
            >
              <span className="w-7 h-7 rounded-full bg-white/15 flex items-center justify-center">
                {isRunning ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" strokeWidth={2} />
                ) : feedback === 'success' ? (
                  <Check className="w-4 h-4" strokeWidth={2} />
                ) : (
                  <Play className="w-3.5 h-3.5 fill-current" strokeWidth={1.5} />
                )}
              </span>
              <span>
                {isStudentWeb
                  ? studentSheetMode === 'collapsed'
                    ? 'Preview'
                    : 'Code'
                  : isRunning
                    ? runPhase === 'compiling'
                      ? 'Compiling'
                      : 'Running'
                    : 'Run'}
              </span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
