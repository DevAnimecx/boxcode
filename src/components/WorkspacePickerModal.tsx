import React, { useEffect, useState } from 'react';
import { Folder, FileCode2, Lock, Plus, ShieldCheck, X } from 'lucide-react';
import { useBoxAuth } from '../auth/supabaseAuth';
import { LANGUAGES, type LanguageId } from '../data/languages';
import type { WorkspaceFileMeta, WorkspaceFolder } from '../workspace/db';
import { getLockoutRemainingSec, hasPasscode, setPasscode, verifyPasscode } from '../workspace/passcode';
import {
  formatBytes,
  listWorkspaceFiles,
  readWorkspaceFile,
  saveWorkspaceFile,
  WORKSPACE_FOLDERS,
  type WorkspaceFileWithContent,
} from '../workspace/storage';

interface WorkspacePickerModalProps {
  mode: 'pick' | 'save';
  initialFileName?: string;
  initialLanguage?: LanguageId;
  initialContent?: string;
  initialFolder?: WorkspaceFolder;
  practiceLink?: { problemId: string; orderNum?: number; title?: string };
  onClose: () => void;
  onPickedFile?: (file: WorkspaceFileWithContent) => void;
  onSavedFile?: (meta: WorkspaceFileMeta) => void;
}

export function WorkspacePickerModal({
  mode,
  initialFileName = 'solution.py',
  initialLanguage = 'python',
  initialContent = '',
  initialFolder = 'practice',
  practiceLink,
  onClose,
  onPickedFile,
  onSavedFile,
}: WorkspacePickerModalProps) {
  const { userId } = useBoxAuth();
  const scopeKey = userId || 'guest';

  const [gate, setGate] = useState<'checking' | 'setup' | 'unlock' | 'unlocked'>('checking');
  const [pin, setPin] = useState('');
  const [pinError, setPinError] = useState('');
  const [lockoutSec, setLockoutSec] = useState(0);

  const [folder, setFolder] = useState<WorkspaceFolder>(initialFolder);
  const [files, setFiles] = useState<WorkspaceFileMeta[]>([]);
  const [saveName, setSaveName] = useState(initialFileName);

  useEffect(() => {
    (async () => {
      const has = await hasPasscode(scopeKey);
      const rem = await getLockoutRemainingSec(scopeKey);
      setLockoutSec(rem);
      setGate(has ? 'unlock' : 'setup');
    })();
  }, [scopeKey]);

  useEffect(() => {
    if (lockoutSec <= 0) return;
    const t = setInterval(() => setLockoutSec((s) => Math.max(0, s - 1)), 1000);
    return () => clearInterval(t);
  }, [lockoutSec]);

  useEffect(() => {
    if (gate === 'unlocked') {
      listWorkspaceFiles(folder).then(setFiles);
    }
  }, [gate, folder]);

  const handleSetupPin = async (e: React.FormEvent) => {
    e.preventDefault();
    setPinError('');
    try {
      await setPasscode(pin, scopeKey);
      setPin('');
      setGate('unlocked');
    } catch (err) {
      setPinError(err instanceof Error ? err.message : 'Invalid passcode');
    }
  };

  const handleUnlockPin = async (e: React.FormEvent) => {
    e.preventDefault();
    setPinError('');
    const res = await verifyPasscode(pin, scopeKey);
    if (res.ok) {
      setPin('');
      setGate('unlocked');
    } else {
      setLockoutSec(res.lockoutSec);
      setPinError(
        res.lockoutSec > 0
          ? `Too many attempts. Locked for ${res.lockoutSec}s.`
          : `Incorrect passcode (attempt ${res.attempts}/5)`
      );
    }
  };

  const handlePick = async (meta: WorkspaceFileMeta) => {
    const full = await readWorkspaceFile(meta.id);
    if (full && onPickedFile) {
      onPickedFile(full);
      onClose();
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const meta = await saveWorkspaceFile({
      name: saveName,
      folder,
      language: initialLanguage,
      content: initialContent,
      practiceProblemId: practiceLink?.problemId,
      practiceOrderNum: practiceLink?.orderNum,
      practiceTitle: practiceLink?.title,
    });
    onSavedFile?.(meta);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-2xl bg-[#161622] border border-slate-800 text-slate-100 p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="font-bold text-sm flex items-center gap-2">
            <Folder className="w-4 h-4 text-emerald-400" />
            <span>{mode === 'pick' ? 'Open File from Workspace' : 'Save to Local Workspace'}</span>
          </h3>
          <button type="button" onClick={onClose} className="p-1 text-slate-400 hover:text-white">
            <X className="w-4 h-4" />
          </button>
        </div>

        {gate === 'checking' && <div className="text-xs text-slate-400 py-6 text-center">Checking workspace lock...</div>}

        {gate === 'setup' && (
          <form onSubmit={handleSetupPin} className="space-y-3">
            <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-xs text-emerald-200 flex items-start gap-2">
              <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5" />
              <span>First-time setup: choose a 4–6 digit passcode to protect your local browser workspace.</span>
            </div>
            <input
              type="password"
              inputMode="numeric"
              maxLength={6}
              value={pin}
              onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
              placeholder="4–6 digit passcode"
              className="w-full px-3 py-2.5 rounded-xl bg-[#0D0D14] border border-slate-700 text-center font-mono tracking-[8px] text-lg"
              autoFocus
            />
            {pinError && <p className="text-xs text-rose-400">{pinError}</p>}
            <button
              type="submit"
              className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-sm"
            >
              Create Workspace
            </button>
          </form>
        )}

        {gate === 'unlock' && (
          <form onSubmit={handleUnlockPin} className="space-y-3">
            <div className="flex items-center gap-2 text-xs text-slate-300">
              <Lock className="w-4 h-4 text-emerald-400" />
              <span>Enter your Workspace passcode to continue:</span>
            </div>
            <input
              type="password"
              inputMode="numeric"
              maxLength={6}
              disabled={lockoutSec > 0}
              value={pin}
              onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
              placeholder="••••"
              className="w-full px-3 py-2.5 rounded-xl bg-[#0D0D14] border border-slate-700 text-center font-mono tracking-[8px] text-lg disabled:opacity-50"
              autoFocus
            />
            {pinError && <p className="text-xs text-rose-400">{pinError}</p>}
            <button
              type="submit"
              disabled={lockoutSec > 0}
              className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-sm disabled:opacity-50"
            >
              {lockoutSec > 0 ? `Locked (${lockoutSec}s)` : 'Unlock Workspace'}
            </button>
          </form>
        )}

        {gate === 'unlocked' && (
          <div className="space-y-3">
            <div className="flex gap-1.5">
              {WORKSPACE_FOLDERS.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setFolder(f.id)}
                  className={`flex-1 py-1.5 rounded-lg text-xs font-medium border ${
                    folder === f.id
                      ? 'bg-emerald-500/15 border-emerald-500 text-emerald-300'
                      : 'bg-[#0D0D14] border-slate-800 text-slate-400'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            {mode === 'save' ? (
              <form onSubmit={handleSave} className="space-y-3">
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Filename</label>
                  <input
                    required
                    value={saveName}
                    onChange={(e) => setSaveName(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-[#0D0D14] border border-slate-700 text-sm font-mono"
                  />
                </div>
                <button
                  type="submit"
                  className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-sm flex items-center justify-center gap-1.5"
                >
                  <Plus className="w-4 h-4" />
                  <span>Save to {folder}</span>
                </button>
              </form>
            ) : (
              <div className="max-h-60 overflow-y-auto divide-y divide-slate-800 rounded-xl border border-slate-800 bg-[#0D0D14]">
                {files.length === 0 ? (
                  <div className="p-6 text-center text-xs text-slate-400">No files in {folder} yet.</div>
                ) : (
                  files.map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => handlePick(f)}
                      className="w-full px-3 py-2.5 text-left flex items-center justify-between hover:bg-emerald-500/10 text-xs"
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <FileCode2 className="w-4 h-4 text-emerald-400 shrink-0" />
                        <span className="font-medium truncate">{f.name}</span>
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-800 text-slate-300">
                          {LANGUAGES[f.language as LanguageId]?.shortLabel || f.language}
                        </span>
                      </span>
                      <span className="font-mono text-slate-400 shrink-0">{formatBytes(f.size)}</span>
                    </button>
                  ))
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
