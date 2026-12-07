import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Bug,
  Check,
  Copy,
  Download,
  ExternalLink,
  FileCode2,
  Folder,
  FolderInput,
  FolderOutput,
  Lock,
  MoreVertical,
  Play,
  Plus,
  Save,
  Search,
  Settings,
  ShieldCheck,
  Target,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useBoxAuth } from '../auth/supabaseAuth';
import { AuthModal } from '../components/AuthModal';
import { CodeEditor, type CodeEditorHandle } from '../components/CodeEditor';
import { MobileTabBar } from '../components/MobileTabBar';
import { PinPad } from '../components/PinPad';
import { SubmitToPracticeModal } from '../components/SubmitToPracticeModal';
import { SymbolBar } from '../components/SymbolBar';
import { WorldSwitcher } from '../components/WorldSwitcher';
import { LANGUAGES, LANGUAGE_LIST, type LanguageId } from '../data/languages';
import { useEditorStore } from '../store/useEditorStore';
import { useCodeRunner } from '../utils/useRunner';
import { navigate } from '../utils/router';
import type { WorkspaceFileMeta, WorkspaceFolder } from '../workspace/db';
import {
  changePasscode,
  getLockoutRemainingSec,
  hasPasscode,
  resetWorkspaceLocal,
  setPasscode,
  verifyPasscode,
} from '../workspace/passcode';
import {
  deleteWorkspaceFile,
  duplicateWorkspaceFile,
  exportAllAsZip,
  exportAllToFolderChromium,
  exportFileToDisk,
  formatBytes,
  getDefaultFileNameForLang,
  getSavedExportDirHandle,
  getWorkspaceStorageUsage,
  importFilesFromDisk,
  importFromFolderChromium,
  listWorkspaceFiles,
  moveWorkspaceFile,
  readWorkspaceFile,
  renameWorkspaceFile,
  saveWorkspaceFile,
  supportsDirectoryPicker,
  WORKSPACE_FOLDERS,
  type WorkspaceFileWithContent,
} from '../workspace/storage';

const INACTIVITY_LOCK_MS = 5 * 60 * 1000;

function formatRelativeTime(ts: number): string {
  const diff = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diff < 60) return 'just now';
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  return `${Math.floor(diff / 86400)}d ago`;
}

export function WorkspacePage({ initialFolder }: { initialFolder?: string }) {
  const { isSignedIn, userId, displayName, email } = useBoxAuth();
  const scopeKey = userId || 'guest';

  const [gate, setGate] = useState<'checking' | 'setup' | 'unlock' | 'unlocked'>('checking');
  const [pinError, setPinError] = useState('');
  const [shakeKey, setShakeKey] = useState(0);
  const [lockoutSec, setLockoutSec] = useState(0);
  const [showAuth, setShowAuth] = useState(false);

  const validInitialFolder: WorkspaceFolder =
    initialFolder === 'lab' ||
    initialFolder === 'practice' ||
    initialFolder === 'drafts' ||
    initialFolder === 'shared'
      ? initialFolder
      : 'lab';

  // Workspace list state
  const [activeFolder, setActiveFolder] = useState<WorkspaceFolder>(validInitialFolder);
  const [files, setFiles] = useState<WorkspaceFileMeta[]>([]);
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState<'modified' | 'name' | 'size'>('modified');
  const [storageUsage, setStorageUsage] = useState({ usedBytes: 0, quotaBytes: 500 * 1024 * 1024 });
  const [menuFileId, setMenuFileId] = useState<string | null>(null);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameText, setRenameText] = useState('');
  const [movingFileId, setMovingFileId] = useState<string | null>(null);
  const [practiceSubmitTarget, setPracticeSubmitTarget] = useState<WorkspaceFileWithContent | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // Modals
  const [showNewModal, setShowNewModal] = useState(false);
  const [newLang, setNewLang] = useState<LanguageId>('c');
  const [newName, setNewName] = useState('main.c');
  const [showSettings, setShowSettings] = useState(false);
  const [currPin, setCurrPin] = useState('');
  const [nextPin, setNextPin] = useState('');
  const [settingsMsg, setSettingsMsg] = useState('');

  // Export passcode confirmation modal
  const [showExportConfirm, setShowExportConfirm] = useState(false);
  const [exportPin, setExportPin] = useState('');
  const [exportErr, setExportErr] = useState('');
  const [hasSavedDir, setHasSavedDir] = useState(false);

  // Inline File Editor state
  const [openFile, setOpenFile] = useState<WorkspaceFileWithContent | null>(null);
  const [editorCode, setEditorCode] = useState('');
  const [dirty, setDirty] = useState(false);
  const [savedPulse, setSavedPulse] = useState(false);
  const { isRunning, liveStdout, liveStderr, run } = useCodeRunner();
  const [inlineOut, setInlineOut] = useState<{ stdout: string; stderr: string; exitCode: number; ms: number } | null>(null);
  const [mobileWsPane, setMobileWsPane] = useState<'code' | 'output'>('code');
  const wsEditorRef = useRef<CodeEditorHandle>(null);

  const addTab = useEditorStore((s) => s.addTab);

  const showToastMsg = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 2600);
  };

  useEffect(() => {
    let active = true;
    setOpenFile(null);
    setPinError('');
    setGate('checking');
    (async () => {
      const has = await hasPasscode(scopeKey);
      const rem = await getLockoutRemainingSec(scopeKey);
      if (!active) return;
      setLockoutSec(rem);
      setGate(has ? 'unlock' : 'setup');
    })();
    return () => {
      active = false;
    };
  }, [scopeKey]);

  useEffect(() => {
    if (lockoutSec <= 0) return;
    const t = setInterval(() => setLockoutSec((s) => Math.max(0, s - 1)), 1000);
    return () => clearInterval(t);
  }, [lockoutSec]);

  // Auto-lock on tab switch (visibilitychange)
  useEffect(() => {
    const onVis = () => {
      if (document.hidden && gate === 'unlocked') {
        setGate('unlock');
        setOpenFile(null);
      }
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, [gate]);

  // Auto-lock after 5 min of inactivity
  const lastActivityRef = useRef(Date.now());
  useEffect(() => {
    if (gate !== 'unlocked') return;
    const bump = () => {
      lastActivityRef.current = Date.now();
    };
    window.addEventListener('pointerdown', bump);
    window.addEventListener('keydown', bump);
    const interval = setInterval(() => {
      if (Date.now() - lastActivityRef.current >= INACTIVITY_LOCK_MS) {
        setGate('unlock');
        setOpenFile(null);
      }
    }, 10_000);
    return () => {
      window.removeEventListener('pointerdown', bump);
      window.removeEventListener('keydown', bump);
      clearInterval(interval);
    };
  }, [gate]);

  const refreshFiles = useCallback(async () => {
    const list = await listWorkspaceFiles(activeFolder);
    setFiles(list);
    const usage = await getWorkspaceStorageUsage();
    setStorageUsage(usage);
  }, [activeFolder]);

  useEffect(() => {
    if (gate === 'unlocked') {
      refreshFiles();
    }
  }, [gate, activeFolder, refreshFiles]);

  // Auto-save open workspace file every 30s
  useEffect(() => {
    if (!openFile || !dirty) return;
    const t = setInterval(async () => {
      await saveWorkspaceFile({
        id: openFile.id,
        name: openFile.name,
        folder: openFile.folder,
        language: openFile.language,
        content: editorCode,
      });
      setDirty(false);
      setSavedPulse(true);
      setTimeout(() => setSavedPulse(false), 1800);
      refreshFiles();
    }, 30_000);
    return () => clearInterval(t);
  }, [openFile, dirty, editorCode, refreshFiles]);

  const handleSetupPin = async (enteredPin: string) => {
    setPinError('');
    try {
      await setPasscode(enteredPin, scopeKey);
      lastActivityRef.current = Date.now();
      setGate('unlocked');
    } catch (err) {
      setShakeKey((k) => k + 1);
      setPinError(err instanceof Error ? err.message : 'Invalid passcode');
    }
  };

  const handleUnlockPin = async (enteredPin: string) => {
    setPinError('');
    const res = await verifyPasscode(enteredPin, scopeKey);
    if (res.ok) {
      lastActivityRef.current = Date.now();
      setGate('unlocked');
    } else {
      setShakeKey((k) => k + 1);
      setLockoutSec(res.lockoutSec);
      setPinError(
        res.lockoutSec > 0
          ? `Too many failed attempts. Locked for ${res.lockoutSec}s.`
          : `Incorrect passcode (${res.attempts}/5)`
      );
    }
  };

  const handleCreateFile = async (e: React.FormEvent) => {
    e.preventDefault();
    const starter = LANGUAGES[newLang]?.starterCode || '';
    const meta = await saveWorkspaceFile({
      name: newName || getDefaultFileNameForLang(newLang),
      folder: activeFolder,
      language: newLang,
      content: starter,
    });
    setShowNewModal(false);
    await refreshFiles();
    setOpenFile({ ...meta, content: starter });
    setEditorCode(starter);
    setDirty(false);
    setInlineOut(null);
  };

  const handleOpenFile = async (meta: WorkspaceFileMeta) => {
    const full = await readWorkspaceFile(meta.id);
    if (!full) return;
    setOpenFile(full);
    setEditorCode(full.content);
    setDirty(false);
    setInlineOut(null);
    setMenuFileId(null);
  };

  const handleSaveOpenFile = async () => {
    if (!openFile) return;
    const updated = await saveWorkspaceFile({
      id: openFile.id,
      name: openFile.name,
      folder: openFile.folder,
      language: openFile.language,
      content: editorCode,
    });
    setOpenFile({ ...updated, content: editorCode });
    setDirty(false);
    setSavedPulse(true);
    setTimeout(() => setSavedPulse(false), 1800);
    refreshFiles();
  };

  const handleOpenInCompiler = async (meta: WorkspaceFileMeta) => {
    const full = await readWorkspaceFile(meta.id);
    if (!full) return;
    const lang = (LANGUAGES[full.language as LanguageId] ? full.language : 'python') as LanguageId;
    addTab(lang, {
      title: full.name,
      code: full.content,
      workspaceFileId: full.id,
      workspaceFolder: full.folder,
      practiceProblemId: full.practiceProblemId,
      practiceOrderNum: full.practiceOrderNum,
      practiceTitle: full.practiceTitle,
    });
    navigate('/editor');
  };

  const handleRunOpenFile = async () => {
    if (!openFile) return;
    setMobileWsPane('output');
    await handleSaveOpenFile();
    const res = await run({
      language: openFile.language,
      code: editorCode,
      stdin: '',
    });
    if (res) {
      setInlineOut({
        stdout: res.stdout,
        stderr: res.stderr,
        exitCode: res.exitCode,
        ms: res.execTimeMs,
      });
    }
  };

  const handleImport = async () => {
    const imported = await importFilesFromDisk(activeFolder);
    if (imported.length > 0) {
      await refreshFiles();
      showToastMsg(`Imported ${imported.length} file(s) into ${activeFolder}`);
    }
  };

  const handleImportFolder = async () => {
    try {
      const imported = await importFromFolderChromium(activeFolder);
      if (imported.length > 0) {
        await refreshFiles();
        showToastMsg(`Imported ${imported.length} file(s) from folder`);
      }
    } catch {
      // cancelled
    }
  };

  const startExportAll = async () => {
    setExportErr('');
    setExportPin('');
    const dir = await getSavedExportDirHandle();
    setHasSavedDir(Boolean(dir));
    setShowExportConfirm(true);
  };

  const handleConfirmExportAll = async (reuseSaved: boolean) => {
    setExportErr('');
    const check = await verifyPasscode(exportPin, scopeKey);
    if (!check.ok) {
      setExportErr(check.lockoutSec > 0 ? `Locked for ${check.lockoutSec}s` : 'Incorrect passcode');
      return;
    }
    const allMetas = await listWorkspaceFiles();
    const allFull = (await Promise.all(allMetas.map((m) => readWorkspaceFile(m.id)))).filter(
      Boolean
    ) as WorkspaceFileWithContent[];
    if (allFull.length === 0) {
      setShowExportConfirm(false);
      showToastMsg('No files to export');
      return;
    }
    try {
      if (supportsDirectoryPicker()) {
        const mode = await exportAllToFolderChromium(allFull, reuseSaved);
        showToastMsg(mode === 'folder' ? 'Exported all files to local folder' : 'Downloaded ZIP');
      } else {
        await exportAllAsZip(allFull);
        showToastMsg('Downloaded boxcode-workspace.zip');
      }
      setShowExportConfirm(false);
    } catch {
      // user cancelled folder picker
    }
  };

  const visibleFiles = useMemo(() => {
    const q = search.trim().toLowerCase();
    const filtered = q ? files.filter((f) => f.name.toLowerCase().includes(q)) : files;
    return [...filtered].sort((a, b) => {
      if (sortBy === 'name') return a.name.localeCompare(b.name);
      if (sortBy === 'size') return b.size - a.size;
      return b.modifiedAt - a.modifiedAt;
    });
  }, [files, search, sortBy]);

  // =================== PASSCODE SETUP / UNLOCK GATE ===================
  if (gate === 'checking') {
    return (
      <div className="min-h-screen bg-[#0F0F14] text-slate-100 flex flex-col">
        <WorldSwitcher activeWorld="workspace" onOpenAuth={() => setShowAuth(true)} />
        <div className="flex-1 flex items-center justify-center text-sm text-slate-400">
          Checking local workspace...
        </div>
      </div>
    );
  }

  if (gate === 'setup' || gate === 'unlock') {
    const isSetup = gate === 'setup';
    return (
      <div className="min-h-screen bg-[#0F0F14] text-slate-100 flex flex-col">
        <WorldSwitcher activeWorld="workspace" onOpenAuth={() => setShowAuth(true)} />
        <main className="flex-1 flex items-center justify-center p-4">
          <div className="w-full max-w-sm rounded-2xl bg-[#161622] border border-slate-800 p-6 space-y-5 shadow-2xl">
            <div className="text-center space-y-2">
              <div className="w-12 h-12 rounded-2xl bg-amber-500/15 border border-amber-500/30 text-amber-400 flex items-center justify-center mx-auto shadow-[0_0_24px_rgba(245,158,11,0.18)]">
                {isSetup ? <Folder className="w-6 h-6" /> : <Lock className="w-6 h-6" />}
              </div>
              <h1 className="text-xl font-bold">{isSetup ? 'Your Workspace Vault' : 'Workspace Locked'}</h1>
              <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-900 border border-slate-800 text-[11px] text-slate-300">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                {isSignedIn ? (
                  <span>
                    {displayName || email} · <strong>1 Account, 1 Passcode</strong>
                  </span>
                ) : (
                  <span>Guest Local Vault</span>
                )}
              </div>
              <p className="text-xs text-slate-400">
                {isSetup
                  ? isSignedIn
                    ? 'Set your single Workspace passcode for this account. Files stay 100% local in OPFS.'
                    : 'Set a local passcode. Your files never leave your browser.'
                  : 'Enter your Workspace passcode or type on your keyboard.'}
              </p>
            </div>

            <PinPad
              mode={isSetup ? 'setup' : 'unlock'}
              disabled={!isSetup && lockoutSec > 0}
              error={lockoutSec > 0 ? `Locked for ${lockoutSec}s` : pinError}
              shakeKey={shakeKey}
              onComplete={isSetup ? handleSetupPin : handleUnlockPin}
            />

            {!isSignedIn && (
              <div className="text-center">
                <button
                  type="button"
                  onClick={() => setShowAuth(true)}
                  className="text-xs text-indigo-400 hover:underline font-medium"
                >
                  Sign in with Supabase to bind 1 passcode to your account →
                </button>
              </div>
            )}

            {isSetup ? (
              <p className="text-[11px] text-slate-500 text-center leading-relaxed">
                Files are stored locally in browser OPFS. Clearing site data deletes them — export regularly for backup.
              </p>
            ) : (
              <div className="text-center pt-1">
                <button
                  type="button"
                  onClick={async () => {
                    if (
                      window.confirm(
                        'Reset Workspace? This removes your passcode AND deletes all local OPFS workspace files for this account.'
                      )
                    ) {
                      await resetWorkspaceLocal(scopeKey);
                      setPinError('');
                      setLockoutSec(0);
                      setGate('setup');
                    }
                  }}
                  className="text-[11px] text-slate-500 hover:text-rose-400 underline"
                >
                  Forgot passcode? Reset workspace
                </button>
              </div>
            )}
          </div>
        </main>
        {showAuth && <AuthModal onClose={() => setShowAuth(false)} />}
      </div>
    );
  }

  // =================== INLINE WORKSPACE FILE EDITOR ===================
  if (openFile) {
    const langId = (LANGUAGES[openFile.language as LanguageId] ? openFile.language : 'python') as LanguageId;
    return (
      <div className="h-dvh lg:h-auto lg:min-h-screen bg-[#0F0F14] text-slate-100 flex flex-col overflow-hidden lg:overflow-visible">
        <WorldSwitcher activeWorld="workspace" onOpenAuth={() => setShowAuth(true)} />

        <header className="px-2.5 sm:px-3 py-2 border-b border-slate-800 bg-[#151520] flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
            <button
              type="button"
              onClick={async () => {
                if (dirty) await handleSaveOpenFile();
                setOpenFile(null);
              }}
              className="p-1.5 rounded-lg border border-slate-700 text-slate-300 hover:bg-slate-800 shrink-0"
              title="Back to Workspace"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <span className="font-mono text-xs sm:text-sm font-semibold truncate">{openFile.name}</span>
            <span className="hidden xs:inline text-[10px] px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30 uppercase shrink-0">
              {openFile.folder}
            </span>
            {dirty && <span className="w-2 h-2 rounded-full bg-rose-400 shrink-0" title="Unsaved changes" />}
            {savedPulse && (
              <span className="inline-flex items-center gap-1 text-[11px] text-emerald-400 shrink-0">
                <Check className="w-3 h-3" /> <span className="hidden sm:inline">Saved</span>
              </span>
            )}
          </div>

          <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleSaveOpenFile}
              className="inline-flex items-center gap-1 px-2 sm:px-2.5 py-1.5 rounded-lg border border-slate-700 text-xs hover:bg-slate-800"
              title="Save"
            >
              <Save className="w-3.5 h-3.5 text-emerald-400" />
              <span className="hidden sm:inline">Save</span>
            </button>
            <button
              type="button"
              onClick={() => exportFileToDisk({ ...openFile, content: editorCode })}
              className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-700 text-xs hover:bg-slate-800"
              title="Export file to disk"
            >
              <Download className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setPracticeSubmitTarget({ ...openFile, content: editorCode })}
              className="inline-flex items-center gap-1 px-2 sm:px-2.5 py-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/10 text-emerald-300 text-xs font-medium"
              title="Submit this file to a Practice problem"
            >
              <Target className="w-3.5 h-3.5" />
              <span className="hidden md:inline">Submit Practice</span>
            </button>
            <button
              type="button"
              onClick={() => handleOpenInCompiler(openFile)}
              className="inline-flex items-center gap-1 px-2 sm:px-2.5 py-1.5 rounded-lg bg-[#4F46E5] hover:bg-indigo-500 text-white text-xs font-semibold"
              title="Open in Full Compiler & Debugger"
            >
              <Bug className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Debug in Compiler</span>
            </button>
            <button
              type="button"
              onClick={handleRunOpenFile}
              disabled={isRunning}
              className="inline-flex items-center gap-1 px-2.5 sm:px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold disabled:opacity-50"
            >
              <Play className="w-3.5 h-3.5" />
              <span>{isRunning ? 'Run...' : 'Run'}</span>
            </button>
          </div>
        </header>

        {/* Mobile Code | Output Segmented Switcher */}
        <div className="lg:hidden px-3 py-1.5 border-b border-slate-800 bg-[#101018] shrink-0">
          <div className="grid grid-cols-2 gap-1 p-0.5 rounded-xl bg-[#0A0A0F] border border-slate-800 text-xs font-semibold">
            <button
              type="button"
              onClick={() => setMobileWsPane('code')}
              className={`py-1.5 rounded-lg transition-colors ${
                mobileWsPane === 'code'
                  ? 'bg-amber-500/20 text-amber-300 border border-amber-500/35'
                  : 'text-slate-400'
              }`}
            >
              Code
            </button>
            <button
              type="button"
              onClick={() => setMobileWsPane('output')}
              className={`py-1.5 rounded-lg transition-colors ${
                mobileWsPane === 'output'
                  ? 'bg-amber-500/20 text-amber-300 border border-amber-500/35'
                  : 'text-slate-400'
              }`}
            >
              Output{inlineOut ? ` (Exit ${inlineOut.exitCode})` : ''}
            </button>
          </div>
        </div>

        <div className="flex-1 min-h-0 flex flex-col lg:flex-row">
          <div
            className={`${
              mobileWsPane === 'code' ? 'flex' : 'hidden lg:flex'
            } flex-1 min-h-0 flex-col border-b lg:border-b-0 lg:border-r border-slate-800`}
            onBlur={() => {
              if (dirty) handleSaveOpenFile();
            }}
          >
            <div className="flex-1 min-h-0">
              <CodeEditor
                ref={wsEditorRef}
                value={editorCode}
                language={langId}
                theme="dark"
                fontSize={14}
                onChange={(val) => {
                  setEditorCode(val);
                  setDirty(true);
                }}
                onRun={handleRunOpenFile}
              />
            </div>
            <div className="lg:hidden">
              <SymbolBar
                onInsert={(sym) => wsEditorRef.current?.insertText(sym)}
                onUndo={() => wsEditorRef.current?.undo()}
                onRedo={() => wsEditorRef.current?.redo()}
                onDismissKeyboard={() => (document.activeElement as HTMLElement | null)?.blur()}
              />
            </div>
          </div>

          <div
            className={`${
              mobileWsPane === 'output' ? 'block flex-1' : 'hidden lg:block'
            } w-full lg:w-96 p-4 bg-[#12121A] space-y-2 overflow-y-auto`}
          >
            <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Output
            </div>
            {isRunning ? (
              <pre className="text-xs font-mono text-slate-300 whitespace-pre-wrap">
                {liveStdout || liveStderr || 'Executing...'}
              </pre>
            ) : inlineOut ? (
              <div className="space-y-2 text-xs font-mono">
                <div className="text-slate-400">
                  Exit {inlineOut.exitCode} · {inlineOut.ms}ms
                </div>
                {inlineOut.stdout && (
                  <pre className="p-2.5 rounded-lg bg-[#0B0B11] border border-slate-800 text-emerald-300 whitespace-pre-wrap">
                    {inlineOut.stdout}
                  </pre>
                )}
                {inlineOut.stderr && (
                  <pre className="p-2.5 rounded-lg bg-[#0B0B11] border border-rose-500/30 text-rose-300 whitespace-pre-wrap">
                    {inlineOut.stderr}
                  </pre>
                )}
              </div>
            ) : (
              <div className="text-xs text-slate-500">Tap ▶ Run to execute your Workspace file.</div>
            )}
          </div>
        </div>

        {practiceSubmitTarget && (
          <SubmitToPracticeModal
            fileName={practiceSubmitTarget.name}
            language={practiceSubmitTarget.language}
            code={practiceSubmitTarget.content}
            onClose={() => setPracticeSubmitTarget(null)}
          />
        )}
      </div>
    );
  }

  // =================== WORKSPACE FILE MANAGER ===================
  return (
    <div className="min-h-screen bg-[#0F0F14] text-slate-100 flex flex-col">
      <WorldSwitcher activeWorld="workspace" onOpenAuth={() => setShowAuth(true)} />

      <main className="flex-1 max-w-4xl w-full mx-auto px-3 sm:px-4 py-5 pb-28 md:pb-8 space-y-4">
        {/* Top Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Folder className="w-5 h-5 text-amber-400" />
            <h1 className="text-lg font-bold tracking-tight">WORKSPACE</h1>
            <span className="text-[11px] px-2 py-0.5 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-emerald-300">
              100% Local OPFS
            </span>
          </div>

          <div className="flex items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search files..."
                className="pl-8 pr-3 py-1.5 rounded-lg bg-[#161622] border border-slate-800 text-xs w-36 sm:w-48 focus:outline-none focus:border-amber-400/50"
              />
            </div>

            <button
              type="button"
              onClick={() => {
                setSettingsMsg('');
                setShowSettings(true);
              }}
              className="p-2 rounded-lg border border-slate-800 bg-[#161622] hover:bg-slate-800"
              title="Workspace Settings"
            >
              <Settings className="w-4 h-4 text-slate-300" />
            </button>

            <button
              type="button"
              onClick={() => setGate('unlock')}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-amber-500/30 bg-amber-500/10 text-amber-300 text-xs font-medium"
              title="Lock Workspace"
            >
              <Lock className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Lock</span>
            </button>
          </div>
        </div>

        {/* Folder Tabs + Sort */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
            {WORKSPACE_FOLDERS.map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setActiveFolder(f.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold border shrink-0 transition-colors ${
                  activeFolder === f.id
                    ? 'bg-amber-500 text-slate-950 border-amber-400'
                    : 'bg-[#161622] border-slate-800 text-slate-300 hover:border-slate-700'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
            className="px-2.5 py-1.5 rounded-lg bg-[#161622] border border-slate-800 text-xs text-slate-300"
          >
            <option value="modified">Sort: Recent</option>
            <option value="name">Sort: Name</option>
            <option value="size">Sort: Size</option>
          </select>
        </div>

        {/* Native App File Cards on Mobile, Clean Table on sm+ */}
        <div className="space-y-2.5 sm:space-y-0 sm:rounded-2xl sm:border sm:border-slate-800 sm:bg-[#161622] sm:divide-y sm:divide-slate-800/80 overflow-visible">
          {visibleFiles.length === 0 ? (
            <div className="p-10 rounded-2xl border border-slate-800 sm:border-0 bg-[#161622] sm:bg-transparent text-center space-y-3">
              <p className="text-sm text-slate-400">No files in {activeFolder} yet.</p>
              <div className="flex flex-wrap justify-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setNewLang('c');
                    setNewName('main.c');
                    setShowNewModal(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-500 text-slate-950 font-semibold text-xs active:scale-95 transition-transform"
                >
                  <Plus className="w-4 h-4" />
                  <span>New File</span>
                </button>
                <button
                  type="button"
                  onClick={handleImport}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-700 text-xs hover:bg-slate-800 active:scale-95 transition-transform"
                >
                  <Upload className="w-4 h-4" />
                  <span>Import File</span>
                </button>
              </div>
            </div>
          ) : (
            visibleFiles.map((f) => (
              <div
                key={f.id}
                className="rounded-2xl sm:rounded-none border border-slate-800/90 sm:border-0 bg-[#161622] sm:bg-transparent px-3.5 py-3 sm:py-0 sm:h-14 sm:px-4 flex items-center justify-between gap-3 hover:bg-white/[0.02] active:scale-[0.99] sm:active:scale-100 transition-all relative shadow-sm sm:shadow-none"
              >
                {renamingId === f.id ? (
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      await renameWorkspaceFile(f.id, renameText);
                      setRenamingId(null);
                      refreshFiles();
                    }}
                    className="flex-1 flex items-center gap-2"
                  >
                    <input
                      autoFocus
                      value={renameText}
                      onChange={(e) => setRenameText(e.target.value)}
                      className="px-2.5 py-1 rounded bg-[#0D0D14] border border-amber-400 text-xs font-mono flex-1"
                    />
                    <button type="submit" className="px-2.5 py-1 rounded bg-amber-500 text-slate-950 text-xs font-semibold">
                      Save
                    </button>
                    <button type="button" onClick={() => setRenamingId(null)} className="text-xs text-slate-400">
                      Cancel
                    </button>
                  </form>
                ) : (
                  <button
                    type="button"
                    onClick={() => handleOpenFile(f)}
                    className="flex-1 min-w-0 text-left flex items-center gap-3"
                  >
                    <span className="w-9 h-9 sm:w-8 sm:h-8 rounded-xl bg-amber-500/12 border border-amber-500/25 flex items-center justify-center shrink-0">
                      <FileCode2 className="w-4 h-4 text-amber-400" />
                    </span>
                    <div className="min-w-0">
                      <div className="text-sm font-semibold sm:font-medium text-slate-100 truncate flex items-center gap-2">
                        <span className="truncate">{f.name}</span>
                        {f.practiceOrderNum && (
                          <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 shrink-0">
                            #{f.practiceOrderNum}
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-400">
                        {LANGUAGES[f.language as LanguageId]?.label || f.language} · {f.folder} ·{' '}
                        {formatRelativeTime(f.modifiedAt)}
                      </div>
                    </div>
                  </button>
                )}

                <div className="flex items-center gap-2 shrink-0">
                  <span className="font-mono text-xs text-slate-400">{formatBytes(f.size)}</span>
                  <button
                    type="button"
                    onClick={() => setMenuFileId(menuFileId === f.id ? null : f.id)}
                    className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-400"
                    aria-label={`Actions for ${f.name}`}
                  >
                    <MoreVertical className="w-4 h-4" />
                  </button>
                </div>

                {menuFileId === f.id && (
                  <>
                    <div className="fixed inset-0 z-30" onClick={() => setMenuFileId(null)} />
                    <div className="absolute right-4 top-12 w-48 rounded-xl bg-[#1C1C2B] border border-slate-700 shadow-2xl p-1.5 z-40 text-xs space-y-0.5">
                      <button
                        type="button"
                        onClick={() => handleOpenFile(f)}
                        className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-white/5 flex items-center gap-2"
                      >
                        <FileCode2 className="w-3.5 h-3.5 text-amber-400" /> Open Editor
                      </button>
                      <button
                        type="button"
                        onClick={() => handleOpenInCompiler(f)}
                        className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-white/5 flex items-center gap-2"
                      >
                        <ExternalLink className="w-3.5 h-3.5 text-indigo-400" /> Open in Compiler
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          const full = await readWorkspaceFile(f.id);
                          if (full) setPracticeSubmitTarget(full);
                          setMenuFileId(null);
                        }}
                        className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-white/5 flex items-center gap-2"
                      >
                        <Target className="w-3.5 h-3.5 text-emerald-400" /> Submit to Practice
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setRenamingId(f.id);
                          setRenameText(f.name);
                          setMenuFileId(null);
                        }}
                        className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-white/5"
                      >
                        Rename
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await duplicateWorkspaceFile(f.id);
                          setMenuFileId(null);
                          refreshFiles();
                        }}
                        className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-white/5 flex items-center gap-2"
                      >
                        <Copy className="w-3.5 h-3.5" /> Duplicate
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setMovingFileId(f.id);
                          setMenuFileId(null);
                        }}
                        className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-white/5"
                      >
                        Move to folder...
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          const full = await readWorkspaceFile(f.id);
                          if (full) await exportFileToDisk(full);
                          setMenuFileId(null);
                        }}
                        className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-white/5 flex items-center gap-2"
                      >
                        <Download className="w-3.5 h-3.5" /> Export file
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await deleteWorkspaceFile(f.id);
                          setMenuFileId(null);
                          refreshFiles();
                        }}
                        className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-rose-500/15 text-rose-300 flex items-center gap-2"
                      >
                        <Trash2 className="w-3.5 h-3.5" /> Delete
                      </button>
                    </div>
                  </>
                )}
              </div>
            ))
          )}
        </div>

        {/* Bottom Actions Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setNewLang('c');
                setNewName('main.c');
                setShowNewModal(true);
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-amber-500/50 bg-amber-500/15 hover:bg-amber-500/25 text-amber-200 text-xs font-semibold"
            >
              <Plus className="w-4 h-4" />
              <span>+ New File</span>
            </button>
            <button
              type="button"
              onClick={handleImport}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-700 bg-[#161622] hover:bg-slate-800 text-xs"
            >
              <Upload className="w-3.5 h-3.5 text-emerald-400" />
              <span>Import</span>
            </button>
            {supportsDirectoryPicker() && (
              <button
                type="button"
                onClick={handleImportFolder}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-700 bg-[#161622] hover:bg-slate-800 text-xs"
              >
                <FolderInput className="w-3.5 h-3.5 text-sky-400" />
                <span>Import Folder</span>
              </button>
            )}
            <button
              type="button"
              onClick={startExportAll}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-700 bg-[#161622] hover:bg-slate-800 text-xs"
            >
              <FolderOutput className="w-3.5 h-3.5 text-amber-400" />
              <span>{supportsDirectoryPicker() ? 'Export to Folder' : 'Export All (ZIP)'}</span>
            </button>
          </div>

          <div className="text-xs text-slate-400 font-mono">
            Storage: {formatBytes(storageUsage.usedBytes)} / {formatBytes(storageUsage.quotaBytes)}
          </div>
        </div>
      </main>

      {/* New File Modal */}
      {showNewModal && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <form
            onSubmit={handleCreateFile}
            className="w-full max-w-sm rounded-2xl bg-[#161622] border border-slate-800 p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-bold text-sm">New File in {activeFolder}</h2>
              <button type="button" onClick={() => setShowNewModal(false)}>
                <X className="w-4 h-4 text-slate-400" />
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {LANGUAGE_LIST.map((l) => (
                <button
                  key={l.id}
                  type="button"
                  onClick={() => {
                    setNewLang(l.id);
                    setNewName(l.defaultFileName);
                  }}
                  className={`px-2.5 py-1 rounded-lg text-xs font-medium border ${
                    newLang === l.id
                      ? 'bg-amber-500 text-slate-950 border-amber-400 font-semibold'
                      : 'bg-[#0D0D14] border-slate-800 text-slate-300'
                  }`}
                >
                  {l.shortLabel}
                </button>
              ))}
            </div>
            <input
              required
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Filename (e.g. exp1.c)"
              className="w-full px-3 py-2 rounded-xl bg-[#0D0D14] border border-slate-700 text-sm font-mono"
            />
            <button
              type="submit"
              className="w-full py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-sm"
            >
              Create File
            </button>
          </form>
        </div>
      )}

      {/* Move Folder Modal */}
      {movingFileId && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <div className="w-full max-w-xs rounded-2xl bg-[#161622] border border-slate-800 p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-sm">Move to Folder</h3>
              <button type="button" onClick={() => setMovingFileId(null)}>
                <X className="w-4 h-4 text-slate-400" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {WORKSPACE_FOLDERS.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={async () => {
                    await moveWorkspaceFile(movingFileId, f.id);
                    setMovingFileId(null);
                    refreshFiles();
                  }}
                  className="py-2 rounded-xl border border-slate-700 bg-[#0D0D14] hover:border-amber-400 text-xs font-semibold"
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Export Passcode Confirmation */}
      {showExportConfirm && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <div className="w-full max-w-sm rounded-2xl bg-[#161622] border border-slate-800 p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-sm flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-amber-400" />
                Confirm Passcode to Export
              </h3>
              <button type="button" onClick={() => setShowExportConfirm(false)}>
                <X className="w-4 h-4 text-slate-400" />
              </button>
            </div>
            <input
              type="password"
              inputMode="numeric"
              maxLength={6}
              value={exportPin}
              onChange={(e) => setExportPin(e.target.value.replace(/\D/g, ''))}
              placeholder="Enter passcode"
              className="w-full px-3 py-2 rounded-xl bg-[#0D0D14] border border-slate-700 text-center font-mono tracking-[8px]"
              autoFocus
            />
            {exportErr && <p className="text-xs text-rose-400">{exportErr}</p>}
            <div className="flex gap-2">
              {hasSavedDir && (
                <button
                  type="button"
                  onClick={() => handleConfirmExportAll(true)}
                  className="flex-1 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold"
                >
                  Use Last Folder
                </button>
              )}
              <button
                type="button"
                onClick={() => handleConfirmExportAll(false)}
                className="flex-1 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold"
              >
                {supportsDirectoryPicker() ? 'Pick Folder' : 'Download ZIP'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Settings (Change Passcode) */}
      {showSettings && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setSettingsMsg('');
              try {
                await changePasscode(currPin, nextPin, scopeKey);
                setCurrPin('');
                setNextPin('');
                setSettingsMsg('Passcode updated!');
              } catch (err) {
                setSettingsMsg(err instanceof Error ? err.message : 'Failed');
              }
            }}
            className="w-full max-w-sm rounded-2xl bg-[#161622] border border-slate-800 p-5 space-y-3"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-sm">Workspace Settings</h3>
              <button type="button" onClick={() => setShowSettings(false)}>
                <X className="w-4 h-4 text-slate-400" />
              </button>
            </div>
            <div className="text-xs text-slate-400">Change Workspace Passcode (4–6 digits)</div>
            <input
              type="password"
              inputMode="numeric"
              maxLength={6}
              value={currPin}
              onChange={(e) => setCurrPin(e.target.value.replace(/\D/g, ''))}
              placeholder="Current passcode"
              className="w-full px-3 py-2 rounded-xl bg-[#0D0D14] border border-slate-700 text-sm font-mono"
            />
            <input
              type="password"
              inputMode="numeric"
              maxLength={6}
              value={nextPin}
              onChange={(e) => setNextPin(e.target.value.replace(/\D/g, ''))}
              placeholder="New passcode (4–6 digits)"
              className="w-full px-3 py-2 rounded-xl bg-[#0D0D14] border border-slate-700 text-sm font-mono"
            />
            {settingsMsg && <p className="text-xs text-emerald-300">{settingsMsg}</p>}
            <button
              type="submit"
              className="w-full py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs"
            >
              Update Passcode
            </button>
          </form>
        </div>
      )}

      {toast && (
        <div className="fixed bottom-4 right-4 z-50 px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-semibold shadow-lg">
          {toast}
        </div>
      )}

      {practiceSubmitTarget && (
        <SubmitToPracticeModal
          fileName={practiceSubmitTarget.name}
          language={practiceSubmitTarget.language}
          code={practiceSubmitTarget.content}
          initialProblemId={practiceSubmitTarget.practiceProblemId}
          onClose={() => setPracticeSubmitTarget(null)}
        />
      )}

      {showAuth && <AuthModal onClose={() => setShowAuth(false)} />}

      {/* Mobile Floating + New File Action Button */}
      <button
        type="button"
        onClick={() => {
          setNewLang('c');
          setNewName('main.c');
          setShowNewModal(true);
        }}
        className="md:hidden fixed right-4 bottom-20 z-30 h-12 px-4 rounded-full bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs shadow-[0_8px_24px_rgba(245,158,11,0.4)] inline-flex items-center gap-1.5 active:scale-95 transition-transform"
      >
        <Plus className="w-4 h-4" strokeWidth={2.5} />
        <span>New File</span>
      </button>

      <MobileTabBar active="workspace" />
    </div>
  );
}
