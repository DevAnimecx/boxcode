import React, { useEffect, useState } from 'react';
import { Copy, FileCode2, Folder, Globe, Lock, Plus, ShieldCheck, X } from 'lucide-react';
import { useBoxAuth } from '../auth/supabaseAuth';
import { LANGUAGES, LANGUAGE_LIST, type LanguageId } from '../data/languages';
import type { WorkspaceFileMeta, WorkspaceFolder } from '../workspace/db';
import { getLockoutRemainingSec, hasPasscode, setPasscode, verifyPasscode } from '../workspace/passcode';
import {
  formatBytes,
  listWorkspaceFiles,
  readWorkspaceFile,
  WORKSPACE_FOLDERS,
} from '../workspace/storage';

interface NewTabSheetProps {
  onClose: () => void;
  onCreateBlankOrTemplate: (lang: LanguageId, mode: 'blank' | 'template') => void;
  onCreateFromWorkspace: (data: {
    lang: LanguageId;
    title: string;
    code: string;
    workspaceFileId: string;
    workspaceFolder: WorkspaceFolder;
    practiceProblemId?: string;
    practiceOrderNum?: number;
    practiceTitle?: string;
  }) => void;
  onCreateFromShareUrl: (data: {
    lang: LanguageId;
    title: string;
    code: string;
    htmlCode?: string;
    cssCode?: string;
    jsCode?: string;
    parentShareId: string;
    expectedStdout?: string;
  }) => void;
  onDuplicateCurrent: () => void;
}

export function NewTabSheet({
  onClose,
  onCreateBlankOrTemplate,
  onCreateFromWorkspace,
  onCreateFromShareUrl,
  onDuplicateCurrent,
}: NewTabSheetProps) {
  const { userId } = useBoxAuth();
  const scopeKey = userId || 'guest';

  const [selectedLang, setSelectedLang] = useState<LanguageId>('python');
  const [startFrom, setStartFrom] = useState<'template' | 'blank' | 'workspace' | 'url'>('template');

  // Workspace inline gate state
  const [wsGate, setWsGate] = useState<'checking' | 'setup' | 'unlock' | 'unlocked'>('checking');
  const [pin, setPin] = useState('');
  const [pinError, setPinError] = useState('');
  const [lockoutSec, setLockoutSec] = useState(0);
  const [wsFolder, setWsFolder] = useState<WorkspaceFolder>('lab');
  const [wsFiles, setWsFiles] = useState<WorkspaceFileMeta[]>([]);
  const [selectedWsFileId, setSelectedWsFileId] = useState<string | null>(null);

  // Share URL state
  const [shareUrl, setShareUrl] = useState('');
  const [urlError, setUrlError] = useState('');
  const [fetchingUrl, setFetchingUrl] = useState(false);

  useEffect(() => {
    if (startFrom !== 'workspace') return;
    (async () => {
      const has = await hasPasscode(scopeKey);
      const rem = await getLockoutRemainingSec(scopeKey);
      setLockoutSec(rem);
      setWsGate(has ? 'unlock' : 'setup');
    })();
  }, [startFrom, scopeKey]);

  useEffect(() => {
    if (lockoutSec <= 0) return;
    const t = setInterval(() => setLockoutSec((s) => Math.max(0, s - 1)), 1000);
    return () => clearInterval(t);
  }, [lockoutSec]);

  useEffect(() => {
    if (startFrom === 'workspace' && wsGate === 'unlocked') {
      listWorkspaceFiles(wsFolder).then((list) => {
        setWsFiles(list);
        setSelectedWsFileId(list[0]?.id ?? null);
      });
    }
  }, [startFrom, wsGate, wsFolder]);

  const handleWsSetup = async () => {
    setPinError('');
    try {
      await setPasscode(pin, scopeKey);
      setPin('');
      setWsGate('unlocked');
    } catch (e) {
      setPinError(e instanceof Error ? e.message : 'Invalid passcode');
    }
  };

  const handleWsUnlock = async () => {
    setPinError('');
    const res = await verifyPasscode(pin, scopeKey);
    if (res.ok) {
      setPin('');
      setWsGate('unlocked');
    } else {
      setLockoutSec(res.lockoutSec);
      setPinError(res.lockoutSec > 0 ? `Locked (${res.lockoutSec}s)` : `Wrong code (${res.attempts}/5)`);
    }
  };

  const handleConfirmCreate = async () => {
    if (startFrom === 'blank' || startFrom === 'template') {
      onCreateBlankOrTemplate(selectedLang, startFrom);
      onClose();
      return;
    }

    if (startFrom === 'workspace') {
      if (!selectedWsFileId) return;
      const full = await readWorkspaceFile(selectedWsFileId);
      if (!full) return;
      const lang = (LANGUAGES[full.language as LanguageId] ? full.language : selectedLang) as LanguageId;
      onCreateFromWorkspace({
        lang,
        title: full.name,
        code: full.content,
        workspaceFileId: full.id,
        workspaceFolder: full.folder,
        practiceProblemId: full.practiceProblemId,
        practiceOrderNum: full.practiceOrderNum,
        practiceTitle: full.practiceTitle,
      });
      onClose();
      return;
    }

    if (startFrom === 'url') {
      setUrlError('');
      const cleaned = shareUrl.trim();
      const match = cleaned.match(/\/s\/([a-zA-Z0-9_-]+)/);
      const shareId = match ? match[1] : cleaned;
      if (!shareId) {
        setUrlError('Paste a valid Box Code share URL or ID');
        return;
      }
      setFetchingUrl(true);
      try {
        const res = await fetch(`/api/share/${encodeURIComponent(shareId)}`);
        const data = await res.json();
        if (!res.ok || data.error) {
          setUrlError(data.error || 'Share not found');
          return;
        }
        const lang = (LANGUAGES[data.language as LanguageId] ? data.language : 'python') as LanguageId;
        onCreateFromShareUrl({
          lang,
          title: data.title || `${shareId}`,
          code: data.code || '',
          htmlCode: data.htmlCode,
          cssCode: data.cssCode,
          jsCode: data.jsCode,
          parentShareId: shareId,
          expectedStdout: data.expectedStdout,
        });
        onClose();
      } catch {
        setUrlError('Failed to fetch shared snippet');
      } finally {
        setFetchingUrl(false);
      }
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div
        className="w-full sm:max-w-lg rounded-t-3xl sm:rounded-2xl border p-5 pb-[calc(20px+env(safe-area-inset-bottom,0px))] sm:pb-5 space-y-4 max-h-[88dvh] overflow-y-auto animate-bc-slide-up"
        style={{
          backgroundColor: 'var(--bc-surface)',
          borderColor: 'var(--bc-border-strong)',
          color: 'var(--bc-text)',
        }}
      >
        <div className="w-10 h-1 rounded-full bg-slate-600/60 mx-auto -mt-1 sm:hidden" />
        <div className="flex items-center justify-between">
          <h3 className="font-bold text-base">New Tab</h3>
          <button type="button" onClick={onClose} className="p-1 opacity-70 hover:opacity-100">
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Language Pills */}
        <div className="space-y-1.5">
          <div className="text-[11px] font-semibold uppercase tracking-wider opacity-70">Language</div>
          <div className="flex flex-wrap gap-1.5">
            {LANGUAGE_LIST.map((l) => (
              <button
                key={l.id}
                type="button"
                onClick={() => setSelectedLang(l.id)}
                className="px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors"
                style={{
                  backgroundColor: selectedLang === l.id ? 'var(--bc-primary)' : 'var(--bc-bg)',
                  borderColor: selectedLang === l.id ? 'var(--bc-primary)' : 'var(--bc-border)',
                  color: selectedLang === l.id ? '#FFFFFF' : 'var(--bc-text)',
                }}
              >
                {l.label}
              </button>
            ))}
          </div>
        </div>

        {/* Start From */}
        <div className="space-y-1.5">
          <div className="text-[11px] font-semibold uppercase tracking-wider opacity-70">Start from</div>
          <div className="grid grid-cols-2 gap-2 text-xs">
            {[
              { id: 'template', label: 'Template (starter)', icon: FileCode2 },
              { id: 'blank', label: 'Blank file', icon: Plus },
              { id: 'workspace', label: 'From Workspace', icon: Folder },
              { id: 'url', label: 'From Shared URL', icon: Globe },
            ].map((opt) => {
              const Icon = opt.icon;
              const active = startFrom === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setStartFrom(opt.id as typeof startFrom)}
                  className="px-3 py-2.5 rounded-xl border text-left flex items-center gap-2 font-medium"
                  style={{
                    backgroundColor: active ? 'rgba(79,70,229,0.16)' : 'var(--bc-bg)',
                    borderColor: active ? 'var(--bc-primary)' : 'var(--bc-border)',
                  }}
                >
                  <Icon className="w-4 h-4 shrink-0 text-indigo-400" />
                  <span>{opt.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Workspace Picker */}
        {startFrom === 'workspace' && (
          <div className="p-3.5 rounded-xl border border-emerald-500/25 bg-[#0D0D14] space-y-3">
            {wsGate === 'checking' && <div className="text-xs text-slate-400">Checking Workspace lock...</div>}

            {wsGate === 'setup' && (
              <div className="space-y-2">
                <div className="text-xs text-emerald-300 flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4" />
                  <span>Set a 4–6 digit Workspace passcode</span>
                </div>
                <div className="flex gap-2">
                  <input
                    type="password"
                    inputMode="numeric"
                    maxLength={6}
                    value={pin}
                    onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
                    placeholder="4–6 digits"
                    className="flex-1 px-3 py-2 rounded-lg bg-[#161622] border border-slate-700 text-sm font-mono"
                  />
                  <button
                    type="button"
                    onClick={handleWsSetup}
                    className="px-3 py-2 rounded-lg bg-emerald-600 text-white text-xs font-semibold"
                  >
                    Set PIN
                  </button>
                </div>
                {pinError && <p className="text-xs text-rose-400">{pinError}</p>}
              </div>
            )}

            {wsGate === 'unlock' && (
              <div className="space-y-2">
                <div className="text-xs text-amber-300 flex items-center gap-1.5">
                  <Lock className="w-4 h-4" />
                  <span>Workspace locked — enter passcode</span>
                </div>
                <div className="flex gap-2">
                  <input
                    type="password"
                    inputMode="numeric"
                    maxLength={6}
                    disabled={lockoutSec > 0}
                    value={pin}
                    onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
                    placeholder="••••"
                    className="flex-1 px-3 py-2 rounded-lg bg-[#161622] border border-slate-700 text-sm font-mono"
                  />
                  <button
                    type="button"
                    disabled={lockoutSec > 0}
                    onClick={handleWsUnlock}
                    className="px-3 py-2 rounded-lg bg-emerald-600 text-white text-xs font-semibold disabled:opacity-50"
                  >
                    {lockoutSec > 0 ? `${lockoutSec}s` : 'Unlock →'}
                  </button>
                </div>
                {pinError && <p className="text-xs text-rose-400">{pinError}</p>}
              </div>
            )}

            {wsGate === 'unlocked' && (
              <div className="space-y-2">
                <div className="flex gap-1">
                  {WORKSPACE_FOLDERS.map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setWsFolder(f.id)}
                      className={`flex-1 py-1 rounded text-[11px] font-semibold ${
                        wsFolder === f.id
                          ? 'bg-emerald-500 text-slate-950'
                          : 'bg-[#161622] text-slate-400'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
                <div className="max-h-40 overflow-y-auto divide-y divide-slate-800 rounded-lg border border-slate-800">
                  {wsFiles.length === 0 ? (
                    <div className="p-4 text-center text-xs text-slate-400">No files in {wsFolder}.</div>
                  ) : (
                    wsFiles.map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setSelectedWsFileId(f.id)}
                        className={`w-full px-3 py-2 text-left text-xs flex items-center justify-between ${
                          selectedWsFileId === f.id ? 'bg-emerald-500/20 text-emerald-200' : 'hover:bg-white/5'
                        }`}
                      >
                        <span className="truncate font-medium">{f.name}</span>
                        <span className="font-mono text-[11px] opacity-70">{formatBytes(f.size)}</span>
                      </button>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Shared URL Input */}
        {startFrom === 'url' && (
          <div className="space-y-2">
            <input
              value={shareUrl}
              onChange={(e) => setShareUrl(e.target.value)}
              placeholder="Paste boxcode.dev/s/abc123 or snippet ID..."
              className="w-full px-3 py-2.5 rounded-xl bg-[#0D0D14] border border-slate-700 text-xs font-mono"
            />
            {urlError && <p className="text-xs text-rose-400">{urlError}</p>}
          </div>
        )}

        <div className="flex flex-col sm:flex-row gap-2 pt-1">
          <button
            type="button"
            disabled={
              fetchingUrl ||
              (startFrom === 'workspace' && (wsGate !== 'unlocked' || !selectedWsFileId))
            }
            onClick={handleConfirmCreate}
            className="flex-1 py-3 rounded-xl text-white font-semibold text-sm flex items-center justify-center gap-1.5 disabled:opacity-50"
            style={{ backgroundColor: 'var(--bc-primary)' }}
          >
            <Plus className="w-4 h-4" />
            <span>{fetchingUrl ? 'Loading...' : 'Create Tab'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onDuplicateCurrent();
              onClose();
            }}
            className="px-4 py-3 rounded-xl border text-xs font-medium flex items-center justify-center gap-1.5 hover:bg-white/5"
            style={{ borderColor: 'var(--bc-border-strong)' }}
          >
            <Copy className="w-3.5 h-3.5" />
            <span>Duplicate Tab</span>
          </button>
        </div>
      </div>
    </div>
  );
}
