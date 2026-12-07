import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowDownToLine,
  Bug,
  Camera,
  Check,
  Clock,
  Copy,
  Download,
  Eye,
  Folder,
  FolderCode,
  GitCompare,
  Keyboard,
  Loader2,
  MonitorSmartphone,
  Moon,
  MoreHorizontal,
  Palette,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Settings2,
  Share2,
  SkipBack,
  SkipForward,
  Sparkles,
  Square,
  Sun,
  Target,
  Terminal,
  Users,
  Wand2,
  WifiOff,
  X,
} from 'lucide-react';
import { AuthModal } from '../components/AuthModal';
import { BreakpointMenuModal } from '../components/BreakpointMenuModal';
import { CodeDiffModal } from '../components/CodeDiffModal';
import { CodeEditor, type CodeEditorHandle } from '../components/CodeEditor';
import { DebugDock } from '../components/DebugDock';
import { HistoryModal } from '../components/HistoryModal';
import { HtmlPreview } from '../components/HtmlPreview';
import { NewTabSheet } from '../components/NewTabSheet';
import { OutputPanel } from '../components/OutputPanel';
import { ShareModal } from '../components/ShareModal';
import { SnapModal } from '../components/SnapModal';
import { SubmitToPracticeModal } from '../components/SubmitToPracticeModal';
import { SymbolBar } from '../components/SymbolBar';
import { ThemeForgeModal } from '../components/ThemeForgeModal';
import { WorkspacePickerModal } from '../components/WorkspacePickerModal';
import { WorldSwitcher } from '../components/WorldSwitcher';
import { LANGUAGES, LANGUAGE_LIST, type LanguageId } from '../data/languages';
import { decodeThemeConfig } from '../data/themes';
import { useAuthStore } from '../store/useAuthStore';
import { useDebugStore } from '../store/useDebugStore';
import {
  resolveTheme,
  useEditorStore,
  type ThemeSetting,
} from '../store/useEditorStore';
import { useSmartDebugStore } from '../store/useSmartDebugStore';
import { playErrorDiscord, playSuccessChime } from '../utils/codeAudio';
import { formatSourceCode } from '../utils/codeFormatter';
import { saveCodeSnapshot } from '../utils/codeHistory';
import { estimateCodeComplexity } from '../utils/complexityEstimator';
import { runOfflineCode } from '../utils/offlineRunner';
import { navigate } from '../utils/router';
import type { PredictiveWarning } from '../utils/smartDebug';
import { detectLanguageFromCode } from '../utils/smartLangDetect';
import { useCodeRunner } from '../utils/useRunner';
import { saveWorkspaceFile } from '../workspace/storage';

interface EditorPageProps {
  initialLang?: string;
}

export function EditorPage({ initialLang }: EditorPageProps) {
  const {
    tabs,
    activeTabIndex,
    theme,
    customPalette,
    fontSize,
    lastSavedAt,
    practiceContext,
    setActiveTabIndex,
    selectOrAddLanguageTab,
    addTab,
    closeTab,
    renameTab,
    duplicateTab,
    switchActiveLanguage,
    updateActiveCode,
    markTabSavedToWorkspace,
    forkSnippet,
    updateActiveWebCode,
    setActiveWebSubTab,
    setActiveStdin,
    pushRunResult,
    clearPracticeContext,
    setTheme,
    setCustomPalette,
    setFontSize,
    persistNow,
  } = useEditorStore();
  const { user: authUser, authHeaders } = useAuthStore();

  const {
    smartDebugInstalled,
    isInstallingSmart,
    warnings,
    useOfflineRuntime,
    audioFeedbackEnabled,
    analyzeCode,
    dismissWarning,
    installSmartDebug,
    uninstallSmartDebug,
    setUseOfflineRuntime,
    markOfflinePythonInstalled,
    setAudioFeedbackEnabled,
  } = useSmartDebugStore();

  const activeTab = tabs[activeTabIndex] || tabs[0];
  const resolvedTheme = resolveTheme(theme);
  const editorRef = useRef<CodeEditorHandle | null>(null);

  const { isRunning, runPhase, liveStdout, liveStderr, feedback, run } = useCodeRunner();
  const {
    isDebugMode: isDebugging,
    isAttaching,
    trace: debugTrace,
    stepIndex: debugStepIndex,
    isPlaying: isDebugPlaying,
    hitBreakpointLine,
    breakpointsByTab,
    toggleBreakpoint,
    removeBreakpoint,
    startDebug,
    stopDebug,
    stepForward: debugStepForward,
    stepBackward: debugStepBackward,
    stepOver: debugStepOver,
    stepOut: debugStepOut,
    continueExec: debugContinue,
    setIsPlaying: setDebugPlaying,
  } = useDebugStore();

  const tabBreakpoints = breakpointsByTab[activeTab.id] || [];
  const currDebugStep = isDebugging ? debugTrace?.steps?.[debugStepIndex] : undefined;
  const inlineValuesMap = currDebugStep
    ? Object.fromEntries(
        Object.entries(currDebugStep.variables)
          .filter(([k]) => !k.startsWith('__'))
          .map(([k, v]) => [k, v.display])
      )
    : undefined;
  const [editingBpLine, setEditingBpLine] = useState<number | null>(null);
  const lastStepTapRef = useRef<number>(0);

  // Viewport & soft-keyboard tracking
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
  const isMobileLandscape = viewport.w < 940 && viewport.w > viewport.fullH;
  const keyboardOpen = isMobilePortrait && viewport.fullH - viewport.h > 130;

  // Clean consolidated UI overlays
  const [showAddMenu, setShowAddMenu] = useState(false);
  const [showMoreMenu, setShowMoreMenu] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [showStdin, setShowStdin] = useState(false);
  const [showSnap, setShowSnap] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [showDiff, setShowDiff] = useState(false);
  const [showThemeForge, setShowThemeForge] = useState(false);
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [showShortcuts, setShowShortcuts] = useState(false);
  const [showSaveWorkspaceModal, setShowSaveWorkspaceModal] = useState(false);
  const [showSubmitToPractice, setShowSubmitToPractice] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [renamingIdx, setRenamingIdx] = useState<number | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [practiceSubmitting, setPracticeSubmitting] = useState(false);
  const [practiceSubmitBanner, setPracticeSubmitBanner] = useState<{
    allPassed: boolean;
    passedCount: number;
    totalCount: number;
    error?: string;
  } | null>(null);
  const [selectedWarning, setSelectedWarning] = useState<PredictiveWarning | null>(null);
  const [isOfflineRunning, setIsOfflineRunning] = useState(false);
  const [sheetMode, setSheetMode] = useState<'collapsed' | 'half' | 'full'>('collapsed');
  const [sheetDragDy, setSheetDragDy] = useState<number | null>(null);
  const [sharing, setSharing] = useState(false);
  const [shareResult, setShareResult] = useState<{
    id: string;
    expiresAt: number;
    debugStep?: number | null;
  } | null>(null);
  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [tabAnim, setTabAnim] = useState<{ key: number; dir: 'next' | 'prev' }>({
    key: 0,
    dir: 'next',
  });
  const [pullOffset, setPullOffset] = useState(0);
  const [cursorPos, setCursorPos] = useState({ line: 1, col: 1 });

  // Route param sync (/editor/python etc.) & shared Theme Forge URL (?theme=...)
  useEffect(() => {
    if (initialLang) {
      const normalized = initialLang.toLowerCase() as LanguageId;
      if (LANGUAGES[normalized]) {
        selectOrAddLanguageTab(normalized);
      }
    }
    const themeParam = new URLSearchParams(window.location.search).get('theme');
    if (themeParam) {
      const decoded = decodeThemeConfig(themeParam);
      if (decoded) setCustomPalette(decoded);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialLang]);

  // Smart Debug predictive scan (debounced 450ms)
  useEffect(() => {
    if (LANGUAGES[activeTab.language]?.isWebPreview) return;
    const t = window.setTimeout(() => {
      analyzeCode(activeTab.code, activeTab.language);
    }, 450);
    return () => window.clearTimeout(t);
  }, [activeTab.code, activeTab.language, analyzeCode]);

  // Online/Offline listeners
  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  // Auto-save every 30s + debounced 1.5s save on code changes
  useEffect(() => {
    const interval = window.setInterval(() => {
      persistNow();
      saveCodeSnapshot(activeTab.id, activeTab.language, activeTab.code, 'Auto-save').catch(
        () => undefined
      );
    }, 30_000);
    return () => window.clearInterval(interval);
  }, [activeTab.code, activeTab.id, activeTab.language, persistNow]);

  useEffect(() => {
    const t = window.setTimeout(() => {
      persistNow();
    }, 1500);
    return () => window.clearTimeout(t);
  }, [activeTab.code, activeTab.htmlCode, activeTab.cssCode, activeTab.jsCode, persistNow]);

  const isWebTab = LANGUAGES[activeTab.language]?.isWebPreview;
  const latestRun = activeTab.history[0];
  const hasStdin = activeTab.stdin.trim().length > 0;

  const detectedLang = useMemo(() => {
    if (isWebTab) return null;
    const d = detectLanguageFromCode(activeTab.code);
    return d && d !== activeTab.language ? d : null;
  }, [activeTab.code, activeTab.language, isWebTab]);

  const complexityEstimate = useMemo(() => {
    if (isWebTab) return null;
    return estimateCodeComplexity(
      activeTab.code,
      activeTab.language,
      practiceContext?.optimalTime
    );
  }, [activeTab.code, activeTab.language, isWebTab, practiceContext?.optimalTime]);

  const switchTab = (nextIdx: number) => {
    if (nextIdx === activeTabIndex) return;
    const dir = nextIdx > activeTabIndex ? 'next' : 'prev';
    setActiveTabIndex(nextIdx);
    setTabAnim((prev) => ({ key: prev.key + 1, dir }));
  };

  const handleRun = useCallback(async () => {
    if (isWebTab) {
      if (isMobilePortrait) {
        setSheetMode((m) => (m === 'collapsed' ? 'half' : 'collapsed'));
      }
      return;
    }
    if (isMobilePortrait && sheetMode === 'collapsed') {
      setSheetMode('half');
    }

    saveCodeSnapshot(activeTab.id, activeTab.language, activeTab.code, 'Run').catch(
      () => undefined
    );

    const canRunOffline =
      (activeTab.language === 'js' || activeTab.language === 'python') &&
      (!isOnline || useOfflineRuntime);

    if (canRunOffline) {
      setIsOfflineRunning(true);
      try {
        const res = await runOfflineCode(activeTab.language, activeTab.code);
        if (res) {
          if (activeTab.language === 'python' && res.exitCode === 0) {
            markOfflinePythonInstalled(true);
          }
          pushRunResult(activeTab.id, res);
          if (audioFeedbackEnabled) {
            if (res.exitCode === 0) playSuccessChime();
            else playErrorDiscord();
          }
          return;
        }
      } finally {
        setIsOfflineRunning(false);
      }
    }

    await run({
      language: activeTab.language,
      code: activeTab.code,
      stdin: activeTab.stdin,
      onDone: (item) => {
        pushRunResult(activeTab.id, item);
        if (audioFeedbackEnabled) {
          if (item.exitCode === 0) playSuccessChime();
          else playErrorDiscord();
        }
      },
    });
  }, [
    activeTab.code,
    activeTab.id,
    activeTab.language,
    activeTab.stdin,
    audioFeedbackEnabled,
    isMobilePortrait,
    isOnline,
    isWebTab,
    markOfflinePythonInstalled,
    pushRunResult,
    run,
    sheetMode,
    useOfflineRuntime,
  ]);

  const handleDebug = useCallback(async () => {
    if (isWebTab) return;
    if (isMobilePortrait && sheetMode === 'collapsed') {
      setSheetMode('half');
    }
    await startDebug({
      tabId: activeTab.id,
      language: activeTab.language,
      code: activeTab.code,
      stdin: activeTab.stdin,
    });
  }, [
    activeTab.code,
    activeTab.id,
    activeTab.language,
    activeTab.stdin,
    isMobilePortrait,
    isWebTab,
    sheetMode,
    startDebug,
  ]);

  const handleFormatCode = useCallback(() => {
    if (isWebTab) {
      const part =
        activeTab.webSubTab === 'html'
          ? 'htmlCode'
          : activeTab.webSubTab === 'css'
            ? 'cssCode'
            : 'jsCode';
      const val = activeTab[part];
      updateActiveWebCode(part, formatSourceCode(val, activeTab.webSubTab === 'js' ? 'js' : 'html'));
      return;
    }
    updateActiveCode(formatSourceCode(activeTab.code, activeTab.language));
  }, [activeTab, isWebTab, updateActiveCode, updateActiveWebCode]);

  const handleCopyCode = useCallback(async () => {
    const content = isWebTab
      ? activeTab.webSubTab === 'html'
        ? activeTab.htmlCode
        : activeTab.webSubTab === 'css'
          ? activeTab.cssCode
          : activeTab.jsCode
      : activeTab.code;
    try {
      await navigator.clipboard.writeText(content);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 1500);
    } catch {
      // ignore
    }
  }, [activeTab, isWebTab]);

  const handleResetStarter = useCallback(() => {
    const meta = LANGUAGES[activeTab.language];
    if (!meta) return;
    if (isWebTab) {
      updateActiveWebCode('htmlCode', meta.starterHtml || '');
      updateActiveWebCode('cssCode', meta.starterCss || '');
      updateActiveWebCode('jsCode', meta.starterJs || '');
      return;
    }
    updateActiveCode(meta.starterCode);
  }, [activeTab.language, isWebTab, updateActiveCode, updateActiveWebCode]);

  const handleSaveToWorkspace = async () => {
    if (activeTab.workspaceFileId && activeTab.workspaceFolder) {
      const saved = await saveWorkspaceFile({
        id: activeTab.workspaceFileId,
        name: activeTab.title,
        folder: activeTab.workspaceFolder,
        language: activeTab.language,
        content: activeTab.code,
        practiceProblemId: practiceContext?.problemId || activeTab.practiceProblemId,
        practiceOrderNum: practiceContext?.orderNum || activeTab.practiceOrderNum,
        practiceTitle: practiceContext?.title || activeTab.practiceTitle,
      });
      markTabSavedToWorkspace(activeTabIndex, {
        id: saved.id,
        folder: saved.folder,
        name: saved.name,
      });
    } else {
      setShowSaveWorkspaceModal(true);
    }
  };

  // Global IDE shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        handleFormatCode();
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        persistNow();
        saveCodeSnapshot(activeTab.id, activeTab.language, activeTab.code, 'Manual Save').catch(
          () => undefined
        );
        if (activeTab.workspaceFileId) {
          handleSaveToWorkspace().catch(() => undefined);
        }
        return;
      }
      if (e.altKey && e.key.toLowerCase() === 't') {
        e.preventDefault();
        setShowAddMenu((v) => !v);
        return;
      }
      if (e.key === 'F5') {
        e.preventDefault();
        if (e.shiftKey) stopDebug();
        else if (isDebugging) debugContinue(activeTab.id);
        else handleDebug();
      } else if (isDebugging && e.key === 'F10') {
        e.preventDefault();
        debugStepOver();
      } else if (isDebugging && e.key === 'F11') {
        e.preventDefault();
        if (e.shiftKey) debugStepOut();
        else debugStepForward();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    activeTab.code,
    activeTab.id,
    activeTab.language,
    debugContinue,
    debugStepForward,
    debugStepOut,
    debugStepOver,
    handleDebug,
    handleFormatCode,
    isDebugging,
    persistNow,
    stopDebug,
  ]);

  const handleDownload = () => {
    const meta = LANGUAGES[activeTab.language];
    const content = isWebTab
      ? `<!doctype html>\n<html>\n<head>\n<meta charset="UTF-8" />\n<style>\n${activeTab.cssCode}\n</style>\n</head>\n<body>\n${activeTab.htmlCode}\n<script>\n${activeTab.jsCode}\n</script>\n</body>\n</html>`
      : activeTab.code;
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = meta.defaultFileName;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleShare = async (asBugHunt = false) => {
    setSharing(true);
    try {
      const expected = asBugHunt
        ? window.prompt('Expected stdout for this Bug Hunt (Fork & Fix):', latestRun?.stdout || '') ?? ''
        : activeTab.expectedStdout || '';
      const forkPassed =
        activeTab.parentShareId && activeTab.expectedStdout
          ? (latestRun?.stdout || '').trim() === activeTab.expectedStdout.trim() && latestRun?.exitCode === 0
          : null;

      const res = await fetch('/api/share', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: activeTab.title,
          language: activeTab.language,
          code: activeTab.code,
          htmlCode: activeTab.htmlCode,
          cssCode: activeTab.cssCode,
          jsCode: activeTab.jsCode,
          stdout: latestRun?.stdout || '',
          stderr: latestRun?.stderr || '',
          exitCode: latestRun?.exitCode ?? null,
          execTimeMs: latestRun?.execTimeMs ?? null,
          debugTrace: isDebugging && debugTrace ? debugTrace : null,
          debugStep: isDebugging && debugTrace ? debugStepIndex : null,
          parentShareId: activeTab.parentShareId || null,
          expectedStdout: expected || null,
          isBugHunt: asBugHunt,
          forkPassed,
        }),
      });
      const data = await res.json();
      if (data.id) {
        setShareResult({
          id: data.id,
          expiresAt: data.expiresAt,
          debugStep: isDebugging && debugTrace ? debugStepIndex : null,
        });
      }
    } finally {
      setSharing(false);
    }
  };

  // Swipe left/right between tabs on mobile
  const tabSwipeRef = useRef<{ x: number; y: number } | null>(null);
  const handleTabTouchStart = (e: React.TouchEvent) => {
    tabSwipeRef.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
  };
  const handleTabTouchEnd = (e: React.TouchEvent) => {
    if (!tabSwipeRef.current) return;
    const dx = e.changedTouches[0].clientX - tabSwipeRef.current.x;
    const dy = e.changedTouches[0].clientY - tabSwipeRef.current.y;
    tabSwipeRef.current = null;
    if (Math.abs(dx) > 42 && Math.abs(dx) > Math.abs(dy) * 1.3) {
      if (dx < 0 && activeTabIndex < tabs.length - 1) switchTab(activeTabIndex + 1);
      else if (dx > 0 && activeTabIndex > 0) switchTab(activeTabIndex - 1);
    }
  };

  // Long-press Run button on mobile -> opens "Run with STDIN"
  const longPressTimerRef = useRef<number | null>(null);
  const longPressedRef = useRef(false);
  const handleRunPointerDown = () => {
    longPressedRef.current = false;
    longPressTimerRef.current = window.setTimeout(() => {
      longPressedRef.current = true;
      setShowStdin(true);
      if (isMobilePortrait) setSheetMode('half');
      if ('vibrate' in navigator) {
        try {
          navigator.vibrate(20);
        } catch {
          // ignore
        }
      }
    }, 460);
  };
  const handleRunPointerUp = () => {
    if (longPressTimerRef.current) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
    if (!longPressedRef.current) handleRun();
  };
  const handleRunPointerCancel = () => {
    if (longPressTimerRef.current) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  };

  // Pull-to-refresh gesture on editor top edge -> re-run
  const pullStartYRef = useRef<number | null>(null);
  const handlePullStart = (e: React.TouchEvent) => {
    const scroller = (e.currentTarget as HTMLElement).querySelector('.cm-scroller');
    if (!scroller || scroller.scrollTop <= 2) pullStartYRef.current = e.touches[0].clientY;
    else pullStartYRef.current = null;
  };
  const handlePullMove = (e: React.TouchEvent) => {
    if (pullStartYRef.current === null) return;
    const dy = e.touches[0].clientY - pullStartYRef.current;
    if (dy > 16 && dy < 95) setPullOffset(dy - 16);
  };
  const handlePullEnd = () => {
    if (pullOffset > 45 && !isRunning) handleRun();
    pullStartYRef.current = null;
    setPullOffset(0);
  };

  const editorValue = isWebTab
    ? activeTab.webSubTab === 'html'
      ? activeTab.htmlCode
      : activeTab.webSubTab === 'css'
        ? activeTab.cssCode
        : activeTab.jsCode
    : activeTab.code;

  const editorLanguage = isWebTab
    ? activeTab.webSubTab === 'html'
      ? 'html-only'
      : activeTab.webSubTab === 'css'
        ? 'css'
        : 'js'
    : activeTab.language;

  const handleEditorChange = (val: string) => {
    if (isWebTab) {
      const part =
        activeTab.webSubTab === 'html'
          ? 'htmlCode'
          : activeTab.webSubTab === 'css'
            ? 'cssCode'
            : 'jsCode';
      updateActiveWebCode(part, val);
    } else {
      updateActiveCode(val);
    }
  };

  const runBtnAnimClass =
    feedback === 'error'
      ? 'animate-bc-shake ring-2 ring-[#F87171]'
      : feedback === 'success'
        ? 'animate-bc-success'
        : '';

  const themeOptions: { id: ThemeSetting; label: string; icon: React.ReactNode }[] = [
    { id: 'dark', label: 'Dark', icon: <Moon className="w-3.5 h-3.5" strokeWidth={1.5} /> },
    { id: 'light', label: 'Light', icon: <Sun className="w-3.5 h-3.5" strokeWidth={1.5} /> },
    { id: 'high-contrast', label: 'Contrast', icon: <Palette className="w-3.5 h-3.5" strokeWidth={1.5} /> },
    { id: 'auto', label: 'Auto', icon: <MonitorSmartphone className="w-3.5 h-3.5" strokeWidth={1.5} /> },
  ];

  const savedLabel = Date.now() - lastSavedAt < 5000 ? 'Saved' : 'Synced';

  const baseSheetPx =
    sheetMode === 'full' ? viewport.h * 0.82 : sheetMode === 'half' ? viewport.h * 0.44 : 0;
  const clampedSheetPx =
    sheetDragDy !== null
      ? Math.max(120, Math.min(viewport.h * 0.88, baseSheetPx - sheetDragDy))
      : baseSheetPx;

  return (
    <div
      className="w-full flex flex-col overflow-hidden animate-bc-fade"
      style={{
        height: isMobilePortrait ? `${viewport.h}px` : '100dvh',
        backgroundColor: 'var(--bc-bg)',
        color: 'var(--bc-text)',
      }}
    >
      {/* Top World Switcher */}
      {!isMobileLandscape && (
        <WorldSwitcher activeWorld="compiler" onOpenAuth={() => setShowAuthModal(true)} />
      )}

      {/* Slim Practice Context Strip (only when solving a Practice problem from Compiler) */}
      {practiceContext && (
        <div className="px-3 py-1.5 border-b border-emerald-500/25 bg-emerald-950/30 flex flex-wrap items-center justify-between gap-2 text-xs shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 font-mono text-[11px] font-bold">
              #{practiceContext.orderNum} · {practiceContext.level}
            </span>
            <span className="font-semibold text-emerald-100 truncate">{practiceContext.title}</span>
            {practiceContext.visibleTestCases.length > 0 && (
              <div className="hidden sm:flex items-center gap-1">
                {practiceContext.visibleTestCases.map((tc, i) => (
                  <button
                    key={i}
                    type="button"
                    onClick={() => {
                      setActiveStdin(tc.stdin);
                      setShowStdin(true);
                    }}
                    className="px-1.5 py-0.5 rounded bg-slate-800/80 border border-slate-700 text-[11px] text-slate-300 hover:border-emerald-500/50"
                  >
                    Case {i + 1}
                  </button>
                ))}
              </div>
            )}
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={practiceSubmitting}
              onClick={async () => {
                if (!authUser) {
                  setShowAuthModal(true);
                  return;
                }
                setPracticeSubmitting(true);
                setPracticeSubmitBanner(null);
                try {
                  const res = await fetch(
                    `/api/practice/${encodeURIComponent(practiceContext.problemId)}/submit`,
                    {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json', ...authHeaders() },
                      credentials: 'include',
                      body: JSON.stringify({
                        code: activeTab.code,
                        language: activeTab.language,
                      }),
                    }
                  );
                  const d = await res.json();
                  if (!res.ok) {
                    setPracticeSubmitBanner({
                      allPassed: false,
                      passedCount: 0,
                      totalCount: 0,
                      error: d.error || 'Submission failed',
                    });
                  } else {
                    setPracticeSubmitBanner({
                      allPassed: Boolean(d.allPassed),
                      passedCount: d.passedCount,
                      totalCount: d.totalCount,
                    });
                  }
                } catch {
                  setPracticeSubmitBanner({
                    allPassed: false,
                    passedCount: 0,
                    totalCount: 0,
                    error: 'Network error',
                  });
                } finally {
                  setPracticeSubmitting(false);
                }
              }}
              className="px-2.5 py-1 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white font-semibold disabled:opacity-50"
            >
              {practiceSubmitting ? 'Submitting...' : 'Submit'}
            </button>
            <button
              type="button"
              onClick={() => navigate(`/practice/${practiceContext.problemId}`)}
              className="px-2 py-1 rounded-md border border-slate-700 text-slate-300 hover:bg-slate-800"
            >
              Problem
            </button>
            <button
              type="button"
              onClick={() => {
                clearPracticeContext();
                setPracticeSubmitBanner(null);
              }}
              className="p-1 text-slate-400 hover:text-slate-200"
              title="Detach practice problem"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          {practiceSubmitBanner && (
            <div
              className={`w-full px-2.5 py-1 rounded text-[11px] font-medium ${
                practiceSubmitBanner.allPassed
                  ? 'bg-emerald-500/20 text-emerald-200'
                  : 'bg-rose-500/20 text-rose-200'
              }`}
            >
              {practiceSubmitBanner.error
                ? practiceSubmitBanner.error
                : practiceSubmitBanner.allPassed
                  ? `Passed all ${practiceSubmitBanner.passedCount}/${practiceSubmitBanner.totalCount} test cases!`
                  : `Passed ${practiceSubmitBanner.passedCount}/${practiceSubmitBanner.totalCount} test cases. Check edge cases or step-debug.`}
            </div>
          )}
        </div>
      )}

      {/* ONE Unified IDE Command & Tab Bar */}
      <div
        onTouchStart={handleTabTouchStart}
        onTouchEnd={handleTabTouchEnd}
        className="h-11 px-2.5 sm:px-3 border-b flex items-center justify-between gap-2 shrink-0 relative"
        style={{
          backgroundColor: 'var(--bc-surface)',
          borderColor: 'var(--bc-border)',
        }}
      >
        {/* Left: Clean File Tabs + New Tab (+) */}
        <div className="flex items-center gap-1.5 min-w-0 flex-1">
          <div className="flex items-center gap-1 overflow-x-auto no-scrollbar min-w-0">
            {tabs.map((tab, idx) => {
              const active = idx === activeTabIndex;
              const meta = LANGUAGES[tab.language];
              const isRenaming = renamingIdx === idx;
              return (
                <div
                  key={tab.id}
                  className="flex items-center rounded-lg border text-xs shrink-0 transition-colors"
                  style={{
                    backgroundColor: active ? 'rgba(79, 70, 229, 0.16)' : 'transparent',
                    borderColor: active ? 'rgba(99, 102, 241, 0.55)' : 'transparent',
                    color: active ? 'var(--bc-text)' : 'var(--bc-text-secondary)',
                  }}
                >
                  {isRenaming ? (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        renameTab(idx, renameDraft);
                        setRenamingIdx(null);
                      }}
                      className="px-2 py-1"
                    >
                      <input
                        autoFocus
                        value={renameDraft}
                        onChange={(e) => setRenameDraft(e.target.value)}
                        onBlur={() => {
                          renameTab(idx, renameDraft);
                          setRenamingIdx(null);
                        }}
                        className="w-24 bg-transparent border-b border-indigo-400 text-xs focus:outline-none"
                      />
                    </form>
                  ) : (
                    <button
                      type="button"
                      onClick={() => switchTab(idx)}
                      onDoubleClick={() => {
                        setRenamingIdx(idx);
                        setRenameDraft(tab.title);
                      }}
                      title="Click to switch · Double-click to rename"
                      className="px-2.5 py-1 font-medium flex items-center gap-1.5"
                    >
                      <span className="font-mono-code text-[10px] px-1 py-0.5 rounded bg-white/5 text-indigo-300">
                        {meta.shortLabel}
                      </span>
                      <span className="truncate max-w-[100px] sm:max-w-[140px]">{tab.title}</span>
                      {tab.workspaceFileId && (
                        <span
                          className="w-1.5 h-1.5 rounded-full bg-amber-400"
                          title="Linked to Workspace"
                        />
                      )}
                      {tab.dirty && (
                        <span className="w-1.5 h-1.5 rounded-full bg-rose-400" title="Unsaved edits" />
                      )}
                    </button>
                  )}
                  {tabs.length > 1 && (
                    <button
                      type="button"
                      onClick={() => closeTab(idx)}
                      className="pr-2 pl-0.5 py-1 opacity-60 hover:opacity-100"
                      aria-label={`Close ${tab.title}`}
                    >
                      <X className="w-3 h-3" strokeWidth={1.7} />
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          {tabs.length < 10 && (
            <button
              type="button"
              onClick={() => setShowAddMenu(true)}
              className="w-7 h-7 rounded-lg border flex items-center justify-center shrink-0 hover:bg-white/5 active:scale-95 transition-all"
              style={{
                borderColor: 'var(--bc-border)',
                color: 'var(--bc-text-secondary)',
              }}
              aria-label="New tab"
              title="New tab (Alt+T)"
            >
              <Plus className="w-3.5 h-3.5" strokeWidth={2} />
            </button>
          )}
        </div>

        {/* Right: Essential Primary Controls Only */}
        <div className="flex items-center gap-1.5 shrink-0">
          {/* Smart Language Switch Suggestion */}
          {detectedLang && (
            <button
              type="button"
              onClick={() => switchActiveLanguage(detectedLang)}
              className="hidden md:inline-flex items-center gap-1 px-2 py-1 rounded-full bg-indigo-500/15 border border-indigo-500/35 text-indigo-300 text-[11px] font-medium hover:bg-indigo-500/25 transition-colors"
              title={`Detected ${LANGUAGES[detectedLang].label}`}
            >
              <Sparkles className="w-3 h-3" />
              <span>{LANGUAGES[detectedLang].shortLabel}?</span>
            </button>
          )}

          {/* Language Selector (compact on mobile, full on desktop) */}
          <select
            value={activeTab.language}
            onChange={(e) => switchActiveLanguage(e.target.value as LanguageId)}
            aria-label="Language"
            className="h-8 max-w-[82px] sm:max-w-none px-1.5 sm:px-2 rounded-lg border text-xs font-medium focus:outline-none cursor-pointer truncate"
            style={{
              backgroundColor: 'var(--bc-bg)',
              borderColor: 'var(--bc-border-strong)',
              color: 'var(--bc-text)',
            }}
          >
            {LANGUAGE_LIST.map((l) => (
              <option key={l.id} value={l.id}>
                {l.label}
              </option>
            ))}
          </select>

          {/* Save to Workspace */}
          <button
            type="button"
            onClick={handleSaveToWorkspace}
            className="hidden sm:inline-flex h-8 px-2.5 rounded-lg border text-xs font-medium items-center gap-1.5 hover:bg-white/5 active:scale-95 transition-all"
            style={{
              borderColor: activeTab.workspaceFileId ? 'rgba(245,158,11,0.45)' : 'var(--bc-border)',
              color: activeTab.workspaceFileId ? '#FBBF24' : 'var(--bc-text-secondary)',
            }}
            title="Save or update in Workspace"
          >
            <Folder className="w-3.5 h-3.5 text-amber-400" />
            <span className="hidden lg:inline">{activeTab.workspaceFileId ? 'Update' : 'Save'}</span>
          </button>

          {/* Linked Practice Submit (only prominent when tab came from Practice) */}
          {!isWebTab && activeTab.practiceOrderNum && !practiceContext && (
            <button
              type="button"
              onClick={() => setShowSubmitToPractice(true)}
              className="hidden sm:inline-flex h-8 px-2.5 rounded-lg border border-emerald-500/40 bg-emerald-500/10 text-emerald-300 text-xs font-semibold items-center gap-1 hover:bg-emerald-500/20"
              title={`Submit solution to Practice #${activeTab.practiceOrderNum}`}
            >
              <Target className="w-3.5 h-3.5" />
              <span>#{activeTab.practiceOrderNum}</span>
            </button>
          )}

          {/* Debug + Run (Desktop & Mobile Landscape) */}
          {!isMobilePortrait && !isWebTab && (
            <>
              <button
                type="button"
                onClick={isDebugging ? stopDebug : handleDebug}
                disabled={isRunning || isAttaching}
                className="h-8 px-2.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 active:scale-95 transition-all disabled:opacity-60 hover:bg-white/5"
                style={{
                  borderColor: isDebugging ? '#10B981' : 'var(--bc-border-strong)',
                  backgroundColor: isDebugging ? 'rgba(16,185,129,0.15)' : 'transparent',
                  color: isDebugging ? '#34D399' : 'var(--bc-text)',
                }}
                title="Step Debugger (F5)"
              >
                {isAttaching ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Bug className="w-3.5 h-3.5" />
                )}
                <span className="hidden md:inline">
                  {isAttaching ? 'Tracing' : isDebugging ? 'Exit' : 'Debug'}
                </span>
              </button>

              <button
                type="button"
                onClick={handleRun}
                disabled={isRunning}
                className={`h-8 px-3.5 rounded-lg text-xs font-semibold text-white inline-flex items-center gap-1.5 active:scale-95 transition-all disabled:opacity-60 shadow-sm ${runBtnAnimClass}`}
                style={{ backgroundColor: 'var(--bc-primary)' }}
                title="Run code (Ctrl/Cmd + Enter)"
              >
                {isRunning ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Play className="w-3.5 h-3.5 fill-current" />
                )}
                <span>{isRunning ? (runPhase === 'compiling' ? 'Compiling' : 'Running') : 'Run'}</span>
              </button>
            </>
          )}

          {/* Clean Tools Overflow Menu (•••) */}
          <div className="relative">
            <button
              type="button"
              onClick={() => {
                setShowMoreMenu((v) => !v);
                setShowSettings(false);
              }}
              className="w-8 h-8 rounded-lg border flex items-center justify-center hover:bg-white/5 active:scale-95 transition-all"
              style={{
                borderColor: showMoreMenu ? 'var(--bc-primary)' : 'var(--bc-border)',
                color: showMoreMenu ? 'var(--bc-text)' : 'var(--bc-text-secondary)',
              }}
              title="Tools & Actions"
              aria-label="Tools and actions"
            >
              <MoreHorizontal className="w-4 h-4" />
            </button>

            {showMoreMenu && (
              <>
                <div className="fixed inset-0 z-30" onClick={() => setShowMoreMenu(false)} />
                <div
                  className="absolute right-0 mt-2 w-56 rounded-xl border p-1.5 z-40 space-y-0.5 text-xs shadow-2xl"
                  style={{
                    backgroundColor: 'var(--bc-surface)',
                    borderColor: 'var(--bc-border-strong)',
                  }}
                >
                  <button
                    type="button"
                    onClick={() => {
                      handleFormatCode();
                      setShowMoreMenu(false);
                    }}
                    className="w-full px-2.5 py-2 rounded-lg flex items-center justify-between hover:bg-white/5 text-left"
                  >
                    <span className="flex items-center gap-2">
                      <Wand2 className="w-3.5 h-3.5 text-indigo-400" />
                      <span>Format Code</span>
                    </span>
                    <kbd className="text-[10px] opacity-60 font-mono">⌘⇧F</kbd>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      handleCopyCode();
                      setShowMoreMenu(false);
                    }}
                    className="w-full px-2.5 py-2 rounded-lg flex items-center gap-2 hover:bg-white/5 text-left"
                  >
                    {copiedCode ? (
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                    ) : (
                      <Copy className="w-3.5 h-3.5 text-slate-400" />
                    )}
                    <span>{copiedCode ? 'Copied!' : 'Copy Code'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      handleResetStarter();
                      setShowMoreMenu(false);
                    }}
                    className="w-full px-2.5 py-2 rounded-lg flex items-center gap-2 hover:bg-white/5 text-left"
                  >
                    <RotateCcw className="w-3.5 h-3.5 text-slate-400" />
                    <span>Reset Starter</span>
                  </button>

                  <div className="my-1 border-t" style={{ borderColor: 'var(--bc-border)' }} />

                  {!isWebTab && (
                    <button
                      type="button"
                      onClick={() => {
                        setShowMoreMenu(false);
                        setShowSubmitToPractice(true);
                      }}
                      className="w-full px-2.5 py-2 rounded-lg flex items-center gap-2 hover:bg-emerald-500/10 text-emerald-300 text-left"
                    >
                      <Target className="w-3.5 h-3.5" />
                      <span>Submit to Practice</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      setShowMoreMenu(false);
                      handleSaveToWorkspace();
                    }}
                    className="w-full px-2.5 py-2 rounded-lg flex items-center gap-2 hover:bg-white/5 text-left sm:hidden"
                  >
                    <Folder className="w-3.5 h-3.5 text-amber-400" />
                    <span>{activeTab.workspaceFileId ? 'Update Workspace' : 'Save to Workspace'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setShowMoreMenu(false);
                      navigate('/templates');
                    }}
                    className="w-full px-2.5 py-2 rounded-lg flex items-center gap-2 hover:bg-white/5 text-left"
                  >
                    <FolderCode className="w-3.5 h-3.5 text-slate-400" />
                    <span>Starter Templates</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setShowMoreMenu(false);
                      navigate('/room');
                    }}
                    className="w-full px-2.5 py-2 rounded-lg flex items-center gap-2 hover:bg-white/5 text-left"
                  >
                    <Users className="w-3.5 h-3.5 text-slate-400" />
                    <span>Teacher Room</span>
                  </button>

                  <div className="my-1 border-t" style={{ borderColor: 'var(--bc-border)' }} />

                  <button
                    type="button"
                    onClick={() => {
                      setShowMoreMenu(false);
                      setShowSnap(true);
                    }}
                    className="w-full px-2.5 py-2 rounded-lg flex items-center gap-2 hover:bg-white/5 text-left"
                  >
                    <Camera className="w-3.5 h-3.5 text-slate-400" />
                    <span>Snap (Photo → Code)</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setShowMoreMenu(false);
                      setShowHistory(true);
                    }}
                    className="w-full px-2.5 py-2 rounded-lg flex items-center gap-2 hover:bg-white/5 text-left"
                  >
                    <Clock className="w-3.5 h-3.5 text-slate-400" />
                    <span>Version History</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setShowMoreMenu(false);
                      setShowDiff(true);
                    }}
                    className="w-full px-2.5 py-2 rounded-lg flex items-center gap-2 hover:bg-white/5 text-left"
                  >
                    <GitCompare className="w-3.5 h-3.5 text-slate-400" />
                    <span>Compare Diff</span>
                  </button>

                  <button
                    type="button"
                    disabled={sharing}
                    onClick={() => {
                      setShowMoreMenu(false);
                      handleShare(false);
                    }}
                    className="w-full px-2.5 py-2 rounded-lg flex items-center gap-2 hover:bg-white/5 text-left disabled:opacity-50"
                  >
                    <Share2 className="w-3.5 h-3.5 text-indigo-400" />
                    <span>{sharing ? 'Sharing...' : 'Share Snippet URL'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setShowMoreMenu(false);
                      handleDownload();
                    }}
                    className="w-full px-2.5 py-2 rounded-lg flex items-center gap-2 hover:bg-white/5 text-left"
                  >
                    <Download className="w-3.5 h-3.5 text-slate-400" />
                    <span>Download File</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setShowMoreMenu(false);
                      setShowShortcuts(true);
                    }}
                    className="w-full px-2.5 py-2 rounded-lg flex items-center gap-2 hover:bg-white/5 text-left"
                  >
                    <Keyboard className="w-3.5 h-3.5 text-slate-400" />
                    <span>Keyboard Shortcuts</span>
                  </button>
                </div>
              </>
            )}
          </div>

          {/* Clean Settings Popover */}
          <div className="relative">
            <button
              type="button"
              onClick={() => {
                setShowSettings((v) => !v);
                setShowMoreMenu(false);
              }}
              className="w-8 h-8 rounded-lg border flex items-center justify-center hover:bg-white/5 active:scale-95 transition-all"
              style={{
                borderColor: showSettings ? 'var(--bc-primary)' : 'var(--bc-border)',
                color: showSettings ? 'var(--bc-text)' : 'var(--bc-text-secondary)',
              }}
              title="Editor Settings"
              aria-label="Editor settings"
            >
              <Settings2 className="w-4 h-4" />
            </button>

            {showSettings && (
              <>
                <div className="fixed inset-0 z-30" onClick={() => setShowSettings(false)} />
                <div
                  className="absolute right-0 mt-2 w-64 rounded-xl border p-3.5 z-40 space-y-3 shadow-2xl"
                  style={{
                    backgroundColor: 'var(--bc-surface)',
                    borderColor: 'var(--bc-border-strong)',
                  }}
                >
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-semibold uppercase tracking-wider opacity-70">
                      Theme
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      {themeOptions.map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setTheme(opt.id)}
                          className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs border text-left"
                          style={{
                            borderColor: theme === opt.id ? 'var(--bc-primary)' : 'var(--bc-border)',
                            backgroundColor:
                              theme === opt.id ? 'rgba(79,70,229,0.14)' : 'transparent',
                          }}
                        >
                          {opt.icon}
                          <span className="truncate">{opt.label}</span>
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium opacity-80">Font Size</span>
                      <span className="font-mono-code text-[11px]">{fontSize}px</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setFontSize(fontSize - 1)}
                        className="flex-1 py-1.5 rounded-lg border text-xs font-semibold hover:bg-white/5"
                        style={{ borderColor: 'var(--bc-border-strong)' }}
                      >
                        A-
                      </button>
                      <button
                        type="button"
                        onClick={() => setFontSize(fontSize + 1)}
                        className="flex-1 py-1.5 rounded-lg border text-xs font-semibold hover:bg-white/5"
                        style={{ borderColor: 'var(--bc-border-strong)' }}
                      >
                        A+
                      </button>
                    </div>
                  </div>

                  <div className="pt-2 border-t space-y-2" style={{ borderColor: 'var(--bc-border)' }}>
                    <button
                      type="button"
                      onClick={() => {
                        setShowSettings(false);
                        setShowThemeForge(true);
                      }}
                      className="w-full py-1.5 px-2.5 rounded-lg border text-xs font-medium flex items-center justify-between hover:bg-white/5"
                      style={{ borderColor: 'var(--bc-border-strong)' }}
                    >
                      <span className="flex items-center gap-1.5">
                        <Palette className="w-3.5 h-3.5 text-indigo-400" />
                        Theme Forge
                      </span>
                      <span className="text-[10px] opacity-70">
                        {customPalette ? customPalette.name : '12+ Themes'}
                      </span>
                    </button>

                    <div className="flex items-center justify-between text-xs">
                      <span>Offline Python / JS</span>
                      <button
                        type="button"
                        onClick={() => setUseOfflineRuntime(!useOfflineRuntime)}
                        className="px-2 py-0.5 rounded border text-[11px] font-semibold"
                        style={{
                          borderColor: useOfflineRuntime ? '#34D399' : 'var(--bc-border-strong)',
                          color: useOfflineRuntime ? '#34D399' : 'var(--bc-text-secondary)',
                        }}
                      >
                        {useOfflineRuntime ? 'Browser' : 'Cloud'}
                      </button>
                    </div>

                    <div className="flex items-center justify-between text-xs">
                      <span>Smart Lint Diagnostics</span>
                      <button
                        type="button"
                        disabled={isInstallingSmart}
                        onClick={() =>
                          smartDebugInstalled ? uninstallSmartDebug() : installSmartDebug()
                        }
                        className="px-2 py-0.5 rounded border text-[11px] font-semibold"
                        style={{
                          borderColor: smartDebugInstalled ? '#FBBF24' : 'var(--bc-border-strong)',
                          color: smartDebugInstalled ? '#FBBF24' : 'var(--bc-text-secondary)',
                        }}
                      >
                        {isInstallingSmart ? '...' : smartDebugInstalled ? 'ON' : 'OFF'}
                      </button>
                    </div>

                    <div className="flex items-center justify-between text-xs">
                      <span>Run Sound Effects</span>
                      <button
                        type="button"
                        onClick={() => setAudioFeedbackEnabled(!audioFeedbackEnabled)}
                        className="px-2 py-0.5 rounded border text-[11px] font-semibold"
                        style={{
                          borderColor: audioFeedbackEnabled ? '#818CF8' : 'var(--bc-border-strong)',
                          color: audioFeedbackEnabled ? '#818CF8' : 'var(--bc-text-secondary)',
                        }}
                      >
                        {audioFeedbackEnabled ? 'ON' : 'OFF'}
                      </button>
                    </div>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Main Split Workspace Surface */}
      <div className="flex-1 min-h-0 relative flex flex-col md:flex-row">
        {/* Editor Pane */}
        <div
          key={tabAnim.key}
          onTouchStart={handlePullStart}
          onTouchMove={handlePullMove}
          onTouchEnd={handlePullEnd}
          className={`min-h-0 flex flex-col ${
            tabAnim.dir === 'prev' ? 'animate-bc-tab-prev' : 'animate-bc-tab'
          } ${
            isMobilePortrait
              ? 'flex-1'
              : isMobileLandscape
                ? 'w-[55%] border-r'
                : 'w-1/2 lg:w-[56%] border-r'
          }`}
          style={{ borderColor: 'var(--bc-border)' }}
        >
          {/* Pull-to-refresh pill */}
          {pullOffset > 8 && (
            <div className="flex justify-center py-1 shrink-0">
              <span
                className="px-3 py-0.5 rounded-full text-[11px] font-medium transition-all"
                style={{
                  backgroundColor:
                    pullOffset > 45 ? 'var(--bc-primary)' : 'rgba(79, 70, 229, 0.16)',
                  color: pullOffset > 45 ? '#FFFFFF' : '#818CF8',
                }}
              >
                {pullOffset > 45 ? 'Release to re-run' : 'Pull down to re-run...'}
              </span>
            </div>
          )}

          {/* HTML/CSS/JS Sub-tabs */}
          {isWebTab && (
            <div
              className="flex items-center justify-between px-3 py-1 border-b shrink-0"
              style={{
                backgroundColor: 'var(--bc-surface)',
                borderColor: 'var(--bc-border)',
              }}
            >
              <div className="flex items-center gap-1">
                {(['html', 'css', 'js'] as const).map((sub) => (
                  <button
                    key={sub}
                    type="button"
                    onClick={() => setActiveWebSubTab(sub)}
                    className="px-2.5 py-0.5 rounded-md text-xs font-mono-code uppercase font-medium transition-colors"
                    style={{
                      backgroundColor:
                        activeTab.webSubTab === sub ? 'var(--bc-primary)' : 'transparent',
                      color:
                        activeTab.webSubTab === sub ? '#FFFFFF' : 'var(--bc-text-secondary)',
                    }}
                  >
                    {sub}
                  </button>
                ))}
              </div>
              <span className="text-[11px] opacity-70">Live Web</span>
            </div>
          )}

          <div className="flex-1 min-h-0 relative">
            <CodeEditor
              ref={editorRef}
              value={editorValue}
              language={editorLanguage}
              theme={resolvedTheme}
              customPalette={customPalette}
              fontSize={fontSize}
              onChange={handleEditorChange}
              onRun={handleRun}
              onCursorChange={setCursorPos}
              breakpoints={isWebTab ? [] : tabBreakpoints}
              debugLine={isWebTab ? null : currDebugStep?.line ?? null}
              hitBreakpointLine={isWebTab ? null : hitBreakpointLine}
              inlineValues={isWebTab ? undefined : inlineValuesMap}
              predictiveWarnings={isWebTab ? [] : warnings}
              onSelectWarning={(w) => setSelectedWarning(w)}
              onToggleBreakpoint={
                isWebTab
                  ? undefined
                  : (line, shiftKey) =>
                      toggleBreakpoint(activeTab.id, line, shiftKey ? { type: 'temporary' } : undefined)
              }
              onBreakpointMenu={isWebTab ? undefined : (line: number) => setEditingBpLine(line)}
            />

            {/* Predictive Warning Popover */}
            {selectedWarning && (
              <div
                className="absolute bottom-3 left-3 right-3 sm:left-auto sm:w-80 rounded-xl border p-3 z-20 space-y-2 text-xs shadow-xl"
                style={{
                  backgroundColor: 'var(--bc-surface)',
                  borderColor: '#FBBF24',
                }}
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="font-semibold text-[#FBBF24] flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    Line {selectedWarning.line}: {selectedWarning.title}
                  </span>
                  <button type="button" onClick={() => setSelectedWarning(null)}>
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
                <p className="m-0 leading-snug">{selectedWarning.explanation}</p>
                {selectedWarning.suggestedFix && (
                  <p className="m-0 text-[11px] text-[#34D399]">{selectedWarning.suggestedFix}</p>
                )}
                <div className="flex items-center gap-2 pt-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      if (!tabBreakpoints.some((b) => b.line === selectedWarning.line)) {
                        toggleBreakpoint(activeTab.id, selectedWarning.line);
                      }
                      setSelectedWarning(null);
                    }}
                    className="px-2.5 py-1 rounded-md bg-[#4F46E5] text-white text-[11px] font-semibold"
                  >
                    Set Breakpoint
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      dismissWarning(selectedWarning.id);
                      setSelectedWarning(null);
                    }}
                    className="px-2.5 py-1 rounded-md border text-[11px]"
                    style={{ borderColor: 'var(--bc-border-strong)' }}
                  >
                    Dismiss
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Quiet Slim Editor Status Footer */}
          {!isMobilePortrait && !isMobileLandscape && (
            <div
              className="h-6 px-3 border-t flex items-center justify-between text-[11px] shrink-0"
              style={{
                backgroundColor: 'var(--bc-surface)',
                borderColor: 'var(--bc-border)',
                color: 'var(--bc-text-secondary)',
              }}
            >
              <div className="flex items-center gap-3">
                <span className="inline-flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                  {savedLabel}
                </span>
                {!isOnline && (
                  <span className="inline-flex items-center gap-1 text-amber-400">
                    <WifiOff className="w-3 h-3" />
                    Offline
                  </span>
                )}
                <span className="font-mono-code">
                  Ln {cursorPos.line}, Col {cursorPos.col}
                </span>
              </div>

              <div className="flex items-center gap-2.5">
                {complexityEstimate && (
                  <span
                    className="inline-flex items-center gap-1 font-mono-code opacity-80"
                    title={`Estimated complexity: ${complexityEstimate.reason}`}
                  >
                    <Activity className="w-3 h-3 text-indigo-400" />
                    {complexityEstimate.time} · {complexityEstimate.space}
                  </span>
                )}
                <button
                  type="button"
                  onClick={handleFormatCode}
                  className="hover:text-white inline-flex items-center gap-1"
                  title="Format code (Ctrl+Shift+F)"
                >
                  <Wand2 className="w-3 h-3" />
                  <span>Format</span>
                </button>
                <button
                  type="button"
                  onClick={handleCopyCode}
                  className="hover:text-white inline-flex items-center gap-1"
                  title="Copy code"
                >
                  {copiedCode ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                  <span>{copiedCode ? 'Copied' : 'Copy'}</span>
                </button>
              </div>
            </div>
          )}

          {/* Mobile Quick Symbol + Undo/Redo Bar (appears automatically while typing on portrait or in landscape) */}
          {((isMobilePortrait && keyboardOpen) || isMobileLandscape) && (
            <SymbolBar
              onInsert={(sym) => editorRef.current?.insertText(sym)}
              onUndo={() => editorRef.current?.undo()}
              onRedo={() => editorRef.current?.redo()}
              onDismissKeyboard={
                isMobilePortrait
                  ? () => (document.activeElement as HTMLElement | null)?.blur()
                  : undefined
              }
            />
          )}
        </div>

        {/* Desktop & Mobile Landscape Right Pane */}
        {!isMobilePortrait && (
          <div className={isMobileLandscape ? 'w-[45%] min-h-0' : 'w-1/2 lg:w-[44%] min-h-0'}>
            {isWebTab ? (
              <HtmlPreview
                htmlCode={activeTab.htmlCode}
                cssCode={activeTab.cssCode}
                jsCode={activeTab.jsCode}
              />
            ) : isDebugging ? (
              <DebugDock
                tabId={activeTab.id}
                code={activeTab.code}
                language={activeTab.language}
                onJumpToLine={(line) => editorRef.current?.jumpToLine(line)}
              />
            ) : (
              <OutputPanel
                history={activeTab.history}
                isRunning={isRunning || isOfflineRunning}
                runPhase={runPhase}
                liveStdout={liveStdout}
                liveStderr={liveStderr}
                stdin={activeTab.stdin}
                code={activeTab.code}
                language={activeTab.language}
                onSetBreakpoint={(line) => toggleBreakpoint(activeTab.id, line)}
                onStdinChange={setActiveStdin}
                onRunWithInput={handleRun}
                onJumpToLine={(line) => editorRef.current?.jumpToLine(line)}
                showStdin={showStdin}
                onToggleStdin={(open) => setShowStdin((v) => open ?? !v)}
              />
            )}
          </div>
        )}

        {/* Mobile Portrait Dimmed Backdrop */}
        {isMobilePortrait && sheetMode !== 'collapsed' && (
          <div
            onClick={() => setSheetMode('collapsed')}
            className="fixed inset-0 bottom-14 bg-black/45 z-20 transition-opacity"
          />
        )}

        {/* Mobile Portrait Bottom Sheet */}
        {isMobilePortrait && sheetMode !== 'collapsed' && (
          <div
            className={`fixed inset-x-0 z-30 border-t shadow-2xl ${
              sheetDragDy === null ? 'bc-sheet-transition' : ''
            }`}
            style={{
              bottom: keyboardOpen ? '0px' : 'calc(58px + env(safe-area-inset-bottom, 0px))',
              height: `${clampedSheetPx}px`,
              borderColor: 'var(--bc-border-strong)',
              borderTopLeftRadius: '24px',
              borderTopRightRadius: '24px',
            }}
          >
            {isWebTab ? (
              <div className="h-full flex flex-col overflow-hidden rounded-t-[24px]">
                <div
                  className="flex items-center justify-between px-4 py-2.5 border-b shrink-0"
                  style={{
                    backgroundColor: 'var(--bc-surface)',
                    borderColor: 'var(--bc-border)',
                  }}
                >
                  <span className="text-xs font-semibold">Live Preview</span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setSheetMode(sheetMode === 'full' ? 'half' : 'full')}
                      className="text-xs px-2.5 py-1 rounded-md border"
                      style={{ borderColor: 'var(--bc-border)' }}
                    >
                      {sheetMode === 'full' ? '45%' : '82%'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setSheetMode('collapsed')}
                      className="p-1"
                      aria-label="Close preview"
                    >
                      <X className="w-4 h-4" strokeWidth={1.5} />
                    </button>
                  </div>
                </div>
                <div className="flex-1 min-h-0">
                  <HtmlPreview
                    htmlCode={activeTab.htmlCode}
                    cssCode={activeTab.cssCode}
                    jsCode={activeTab.jsCode}
                  />
                </div>
              </div>
            ) : isDebugging ? (
              <DebugDock
                tabId={activeTab.id}
                code={activeTab.code}
                language={activeTab.language}
                isMobilePortrait
                onJumpToLine={(line) => {
                  setSheetMode('collapsed');
                  editorRef.current?.jumpToLine(line);
                }}
                onCloseMobileSheet={() => setSheetMode('collapsed')}
              />
            ) : (
              <OutputPanel
                history={activeTab.history}
                isRunning={isRunning || isOfflineRunning}
                runPhase={runPhase}
                liveStdout={liveStdout}
                liveStderr={liveStderr}
                stdin={activeTab.stdin}
                code={activeTab.code}
                language={activeTab.language}
                onStdinChange={setActiveStdin}
                onRunWithInput={handleRun}
                onJumpToLine={(line) => {
                  setSheetMode('collapsed');
                  editorRef.current?.jumpToLine(line);
                }}
                showStdin={showStdin}
                onToggleStdin={(open) => setShowStdin((v) => open ?? !v)}
                isMobilePortrait
                sheetMode={sheetMode}
                onSheetModeChange={setSheetMode}
                onCloseMobileSheet={() => setSheetMode('collapsed')}
                onDragDelta={setSheetDragDy}
              />
            )}
          </div>
        )}
      </div>

      {/* Mobile Portrait Sticky Bottom Bar */}
      {isMobilePortrait && !keyboardOpen && isDebugging && !isWebTab && (
        <div
          className="h-[56px] px-2.5 pb-[env(safe-area-inset-bottom,0px)] border-t flex items-center justify-between gap-1.5 shrink-0 z-40"
          style={{
            backgroundColor: 'var(--bc-surface)',
            borderColor: 'var(--bc-border)',
          }}
        >
          <button
            type="button"
            onClick={() => setSheetMode(sheetMode === 'collapsed' ? 'half' : 'collapsed')}
            className="h-9 px-2.5 rounded-xl border text-xs font-medium flex items-center gap-1"
            style={{
              borderColor: sheetMode !== 'collapsed' ? 'var(--bc-primary)' : 'var(--bc-border-strong)',
              backgroundColor: 'var(--bc-bg)',
            }}
          >
            <Bug className="w-3.5 h-3.5 text-[#34D399]" />
            <span>{sheetMode === 'collapsed' ? 'Panel' : 'Code'}</span>
          </button>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={debugStepBackward}
              disabled={debugStepIndex <= 0}
              className="w-9 h-9 rounded-xl border flex items-center justify-center disabled:opacity-35 active:scale-95 transition-transform"
              style={{ borderColor: 'var(--bc-border-strong)', backgroundColor: 'var(--bc-bg)' }}
              aria-label="Step Back"
            >
              <SkipBack className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => setDebugPlaying(!isDebugPlaying)}
              className="w-10 h-9 rounded-xl text-white flex items-center justify-center active:scale-95 transition-transform"
              style={{ backgroundColor: 'var(--bc-primary)' }}
              aria-label={isDebugPlaying ? 'Pause' : 'Play'}
            >
              {isDebugPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 fill-current" />}
            </button>

            <button
              type="button"
              onClick={() => {
                const now = Date.now();
                if (now - lastStepTapRef.current < 320) debugStepOut();
                else debugStepOver();
                lastStepTapRef.current = now;
              }}
              className="h-9 px-3 rounded-xl border text-xs font-semibold flex items-center gap-1 active:scale-95 transition-transform"
              style={{ borderColor: 'var(--bc-border-strong)', backgroundColor: 'var(--bc-bg)' }}
              title="Tap: Step Over · Double-tap: Step Out"
            >
              <SkipForward className="w-4 h-4" />
              <span>Step</span>
            </button>

            <button
              type="button"
              onClick={debugStepForward}
              className="w-9 h-9 rounded-xl border flex items-center justify-center active:scale-95 transition-transform"
              style={{ borderColor: 'var(--bc-border-strong)', backgroundColor: 'var(--bc-bg)' }}
              aria-label="Step Into"
            >
              <ArrowDownToLine className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => {
                stopDebug();
                setSheetMode('collapsed');
              }}
              className="w-9 h-9 rounded-xl border text-[#F87171] flex items-center justify-center active:scale-95 transition-transform"
              style={{ borderColor: 'rgba(248,113,113,0.35)', backgroundColor: 'var(--bc-bg)' }}
              aria-label="Stop Debug"
            >
              <Square className="w-3.5 h-3.5 fill-current" />
            </button>
          </div>
        </div>
      )}

      {isMobilePortrait && !keyboardOpen && (!isDebugging || isWebTab) && (
        <div
          className="px-3 pt-2 pb-[calc(8px+env(safe-area-inset-bottom,0px))] border-t flex items-center justify-between gap-2 shrink-0 z-40"
          style={{
            backgroundColor: 'var(--bc-surface)',
            borderColor: 'var(--bc-border)',
          }}
        >
          <div className="flex items-center gap-1.5 min-w-0">
            <button
              type="button"
              onClick={() => setSheetMode(sheetMode === 'collapsed' ? 'half' : 'collapsed')}
              className="h-10 px-3 rounded-xl border text-xs font-medium flex items-center gap-1.5 active:scale-95 transition-transform"
              style={{
                borderColor:
                  sheetMode !== 'collapsed' ? 'var(--bc-primary)' : 'var(--bc-border-strong)',
                backgroundColor:
                  sheetMode !== 'collapsed' ? 'rgba(79,70,229,0.12)' : 'var(--bc-bg)',
                color: 'var(--bc-text)',
              }}
            >
              {isWebTab ? (
                <Eye className="w-3.5 h-3.5 text-[#34D399]" strokeWidth={1.6} />
              ) : (
                <Terminal
                  className="w-3.5 h-3.5"
                  strokeWidth={1.6}
                  style={{
                    color: latestRun
                      ? latestRun.exitCode === 0
                        ? 'var(--bc-success)'
                        : 'var(--bc-error)'
                      : 'var(--bc-text-secondary)',
                  }}
                />
              )}
              <span>
                {isWebTab
                  ? sheetMode === 'collapsed'
                    ? 'Preview'
                    : 'Hide'
                  : sheetMode === 'collapsed'
                    ? `Output${activeTab.history.length ? ` (${activeTab.history.length})` : ''}`
                    : 'Hide'}
              </span>
            </button>

            {!isWebTab && (
              <button
                type="button"
                onClick={() => {
                  setShowStdin((v) => !v);
                  if (sheetMode === 'collapsed') setSheetMode('half');
                }}
                aria-label="Toggle STDIN input"
                title="STDIN Input"
                className="relative w-10 h-10 rounded-xl border flex items-center justify-center active:scale-95 transition-transform"
                style={{
                  borderColor: hasStdin || showStdin ? 'var(--bc-primary)' : 'var(--bc-border)',
                  backgroundColor: showStdin ? 'rgba(79,70,229,0.14)' : 'var(--bc-bg)',
                  color: hasStdin || showStdin ? 'var(--bc-text)' : 'var(--bc-text-secondary)',
                }}
              >
                <Keyboard className="w-4 h-4" strokeWidth={1.6} />
                {hasStdin && (
                  <span className="absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full bg-[#4F46E5]" />
                )}
              </button>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {!isWebTab && (
              <button
                type="button"
                onClick={handleDebug}
                disabled={isRunning || isAttaching}
                aria-label="Step Debugger"
                title="Step Debugger"
                className="w-10 h-10 rounded-full border flex items-center justify-center active:scale-95 transition-transform disabled:opacity-60"
                style={{
                  borderColor: 'var(--bc-border-strong)',
                  backgroundColor: 'var(--bc-bg)',
                  color: '#34D399',
                }}
              >
                {isAttaching ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Bug className="w-4 h-4" />
                )}
              </button>
            )}

            <button
              type="button"
              onPointerDown={isWebTab ? undefined : handleRunPointerDown}
              onPointerUp={isWebTab ? undefined : handleRunPointerUp}
              onPointerCancel={isWebTab ? undefined : handleRunPointerCancel}
              onClick={isWebTab ? handleRun : undefined}
              disabled={isRunning}
              aria-label={isWebTab ? 'Toggle Live Preview' : 'Run code'}
              className={`h-10 flex items-center gap-2 pl-1.5 pr-4 rounded-full text-sm font-semibold text-white active:scale-95 transition-transform disabled:opacity-60 select-none ${runBtnAnimClass}`}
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
                {isWebTab
                  ? sheetMode === 'collapsed'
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

      {/* Modals */}
      {editingBpLine !== null && (
        <BreakpointMenuModal
          line={editingBpLine}
          existing={tabBreakpoints.find((b) => b.line === editingBpLine)}
          onSave={(kind, opts) => {
            const exists = tabBreakpoints.some((b) => b.line === editingBpLine);
            if (exists) removeBreakpoint(activeTab.id, editingBpLine);
            toggleBreakpoint(activeTab.id, editingBpLine, { type: kind, ...opts });
          }}
          onRemove={() => removeBreakpoint(activeTab.id, editingBpLine)}
          onClose={() => setEditingBpLine(null)}
        />
      )}

      {shareResult && (
        <ShareModal
          shareId={shareResult.id}
          expiresAt={shareResult.expiresAt}
          debugStep={shareResult.debugStep}
          onClose={() => setShareResult(null)}
        />
      )}

      {showSnap && (
        <SnapModal
          onApplyCode={(code, lang) => {
            if (lang && lang !== activeTab.language) selectOrAddLanguageTab(lang);
            updateActiveCode(code);
          }}
          onClose={() => setShowSnap(false)}
        />
      )}

      {showHistory && (
        <HistoryModal
          tabId={activeTab.id}
          currentCode={activeTab.code}
          onRestore={(code) => updateActiveCode(code)}
          onClose={() => setShowHistory(false)}
        />
      )}

      {showDiff && (
        <CodeDiffModal currentCode={activeTab.code} onClose={() => setShowDiff(false)} />
      )}

      {showAddMenu && (
        <NewTabSheet
          onClose={() => setShowAddMenu(false)}
          onCreateBlankOrTemplate={(lang, mode) => {
            addTab(lang, mode === 'blank' ? { code: '', dirty: false } : { dirty: false });
            setTabAnim((p) => ({ key: p.key + 1, dir: 'next' }));
          }}
          onCreateFromWorkspace={({
            lang,
            title,
            code,
            workspaceFileId,
            workspaceFolder,
            practiceProblemId,
            practiceOrderNum,
            practiceTitle,
          }) => {
            addTab(lang, {
              title,
              code,
              workspaceFileId,
              workspaceFolder,
              practiceProblemId,
              practiceOrderNum,
              practiceTitle,
              dirty: false,
            });
            setTabAnim((p) => ({ key: p.key + 1, dir: 'next' }));
          }}
          onCreateFromShareUrl={({
            lang,
            title,
            code,
            htmlCode,
            cssCode,
            jsCode,
            parentShareId,
            expectedStdout,
          }) => {
            forkSnippet({
              language: lang,
              title,
              code,
              htmlCode,
              cssCode,
              jsCode,
              parentShareId,
              expectedStdout,
            });
            setTabAnim((p) => ({ key: p.key + 1, dir: 'next' }));
          }}
          onDuplicateCurrent={() => {
            duplicateTab(activeTabIndex);
            setTabAnim((p) => ({ key: p.key + 1, dir: 'next' }));
          }}
        />
      )}

      {showSaveWorkspaceModal && (
        <WorkspacePickerModal
          mode="save"
          initialFileName={activeTab.title}
          initialLanguage={activeTab.language}
          initialContent={activeTab.code}
          initialFolder={practiceContext || activeTab.practiceProblemId ? 'practice' : 'drafts'}
          practiceLink={
            practiceContext
              ? {
                  problemId: practiceContext.problemId,
                  orderNum: practiceContext.orderNum,
                  title: practiceContext.title,
                }
              : activeTab.practiceProblemId
                ? {
                    problemId: activeTab.practiceProblemId,
                    orderNum: activeTab.practiceOrderNum,
                    title: activeTab.practiceTitle,
                  }
                : undefined
          }
          onClose={() => setShowSaveWorkspaceModal(false)}
          onSavedFile={(meta) => {
            markTabSavedToWorkspace(activeTabIndex, {
              id: meta.id,
              folder: meta.folder,
              name: meta.name,
            });
          }}
        />
      )}

      {showSubmitToPractice && (
        <SubmitToPracticeModal
          fileName={activeTab.title}
          language={activeTab.language}
          code={activeTab.code}
          initialProblemId={practiceContext?.problemId || activeTab.practiceProblemId}
          onClose={() => setShowSubmitToPractice(false)}
        />
      )}

      {showAuthModal && <AuthModal onClose={() => setShowAuthModal(false)} />}

      {showShortcuts && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
          <div
            className="w-full max-w-md rounded-2xl border p-5 space-y-3"
            style={{
              backgroundColor: 'var(--bc-surface)',
              borderColor: 'var(--bc-border-strong)',
              color: 'var(--bc-text)',
            }}
          >
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-sm flex items-center gap-2">
                <Keyboard className="w-4 h-4 text-indigo-400" />
                <span>Compiler Keyboard Shortcuts</span>
              </h3>
              <button type="button" onClick={() => setShowShortcuts(false)}>
                <X className="w-4 h-4 opacity-70" />
              </button>
            </div>
            <div className="space-y-2 text-xs">
              {[
                ['Ctrl / Cmd + K', 'Open global Command Palette (508 problems, 15 languages)'],
                ['Ctrl / Cmd + Enter', 'Run active code'],
                ['F5', 'Start / Continue Debugger'],
                ['F10 / F11', 'Step Over / Step Into'],
                ['Ctrl / Cmd + Shift + F', 'Auto-format code'],
                ['Ctrl / Cmd + S', 'Save snapshot & sync linked Workspace file'],
                ['Alt + T', 'New tab'],
                ['Double-click Tab', 'Rename file tab'],
              ].map(([key, desc]) => (
                <div key={key} className="flex items-center justify-between py-1 border-b border-white/5">
                  <span style={{ color: 'var(--bc-text-secondary)' }}>{desc}</span>
                  <kbd className="px-2 py-0.5 rounded bg-black/40 border border-white/10 font-mono text-[11px]">
                    {key}
                  </kbd>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {showThemeForge && <ThemeForgeModal onClose={() => setShowThemeForge(false)} />}
    </div>
  );
}
