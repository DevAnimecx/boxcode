import JSZip from 'jszip';
import { LANGUAGES, type LanguageId } from '../data/languages';
import {
  getActiveAuthHeaders,
  getActiveWorkspaceScope,
  openWorkspaceDB,
  type WorkspaceFileMeta,
  type WorkspaceFolder,
} from './db';

export const WORKSPACE_FOLDERS: Array<{ id: WorkspaceFolder; label: string }> = [
  { id: 'lab', label: 'Lab' },
  { id: 'practice', label: 'Practice' },
  { id: 'drafts', label: 'Drafts' },
  { id: 'shared', label: 'Shared' },
];

export interface WorkspaceFileWithContent extends WorkspaceFileMeta {
  content: string;
}

const EXT_TO_LANG: Record<string, LanguageId> = {
  c: 'c',
  h: 'c',
  cpp: 'cpp',
  cc: 'cpp',
  cxx: 'cpp',
  hpp: 'cpp',
  rs: 'rust',
  go: 'go',
  py: 'python',
  js: 'js',
  mjs: 'js',
  ts: 'ts',
  java: 'java',
  rb: 'ruby',
  php: 'php',
  lua: 'lua',
  pl: 'perl',
  sql: 'sql',
  sh: 'bash',
  bash: 'bash',
  html: 'html',
  htm: 'html',
  css: 'html',
};

export function detectLanguageFromName(filename: string): LanguageId {
  const ext = filename.split('.').pop()?.toLowerCase() || '';
  return EXT_TO_LANG[ext] || 'python';
}

export function supportsDirectoryPicker(): boolean {
  return typeof window !== 'undefined' && typeof (window as unknown as { showDirectoryPicker?: unknown }).showDirectoryPicker === 'function';
}

export function supportsSaveFilePicker(): boolean {
  return typeof window !== 'undefined' && typeof (window as unknown as { showSaveFilePicker?: unknown }).showSaveFilePicker === 'function';
}

async function getOPFSWorkspaceDir(scopeKey = getActiveWorkspaceScope()): Promise<FileSystemDirectoryHandle | null> {
  try {
    if (!navigator?.storage?.getDirectory) return null;
    const root = await navigator.storage.getDirectory();
    const ws = await root.getDirectoryHandle('workspace', { create: true });
    return await ws.getDirectoryHandle(scopeKey, { create: true });
  } catch {
    return null;
  }
}

async function writeOPFSFile(folder: WorkspaceFolder, name: string, content: string): Promise<boolean> {
  const ws = await getOPFSWorkspaceDir();
  if (!ws) return false;
  try {
    const dir = await ws.getDirectoryHandle(folder, { create: true });
    const fileHandle = await dir.getFileHandle(name, { create: true });
    const writable = await fileHandle.createWritable();
    await writable.write(content);
    await writable.close();
    return true;
  } catch {
    return false;
  }
}

async function readOPFSFile(folder: WorkspaceFolder, name: string): Promise<string | null> {
  const ws = await getOPFSWorkspaceDir();
  if (!ws) return null;
  try {
    const dir = await ws.getDirectoryHandle(folder);
    const fileHandle = await dir.getFileHandle(name);
    const file = await fileHandle.getFile();
    return await file.text();
  } catch {
    return null;
  }
}

async function removeOPFSFile(folder: WorkspaceFolder, name: string): Promise<void> {
  const ws = await getOPFSWorkspaceDir();
  if (!ws) return;
  try {
    const dir = await ws.getDirectoryHandle(folder);
    await dir.removeEntry(name);
  } catch {
    // ignore missing file
  }
}

export async function listWorkspaceFiles(folder?: WorkspaceFolder): Promise<WorkspaceFileMeta[]> {
  const scopeKey = getActiveWorkspaceScope();
  const db = await openWorkspaceDB();

  if (scopeKey !== 'guest') {
    try {
      const res = await fetch('/api/workspace/files', {
        headers: getActiveAuthHeaders(),
        credentials: 'include',
      });
      if (res.ok) {
        const d = (await res.json()) as {
          files?: Array<{
            id: string;
            name: string;
            language: string;
            content: string;
            practice_problem_id?: string | null;
            practice_order_num?: number | null;
            practice_title?: string | null;
            updated_at: number;
          }>;
        };
        for (const f of d.files || []) {
          const existing = await db.get('files', f.id);
          const fFolder: WorkspaceFolder = existing?.folder || (f.practice_problem_id ? 'practice' : 'lab');
          if (!existing || Number(f.updated_at) > existing.modifiedAt) {
            await writeOPFSFile(fFolder, f.name, f.content || '');
            await db.put('files', {
              id: f.id,
              scopeKey,
              name: f.name,
              folder: fFolder,
              path: `${fFolder}/${f.name}`,
              language: f.language,
              size: new Blob([f.content || '']).size,
              createdAt: existing?.createdAt || Number(f.updated_at),
              modifiedAt: Number(f.updated_at),
              fallbackContent: f.content || '',
              practiceProblemId: f.practice_problem_id || undefined,
              practiceOrderNum: f.practice_order_num ?? undefined,
              practiceTitle: f.practice_title || undefined,
            });
          }
        }
      }
    } catch {
      // offline fallback to local IndexedDB
    }
  }

  const all = (await db.getAll('files')).filter((f) => (f.scopeKey || 'guest') === scopeKey);
  const filtered = folder ? all.filter((f) => f.folder === folder) : all;
  return filtered.sort((a, b) => b.modifiedAt - a.modifiedAt);
}

export async function readWorkspaceFile(id: string): Promise<WorkspaceFileWithContent | null> {
  const scopeKey = getActiveWorkspaceScope();
  const db = await openWorkspaceDB();
  const meta = await db.get('files', id);
  if (!meta || (meta.scopeKey || 'guest') !== scopeKey) return null;
  const opfsContent = await readOPFSFile(meta.folder, meta.name);
  const content = opfsContent ?? meta.fallbackContent ?? '';
  return { ...meta, content };
}

export async function saveWorkspaceFile(input: {
  id?: string;
  name: string;
  folder: WorkspaceFolder;
  language?: string;
  content: string;
  practiceProblemId?: string;
  practiceOrderNum?: number;
  practiceTitle?: string;
}): Promise<WorkspaceFileMeta> {
  const scopeKey = getActiveWorkspaceScope();
  const db = await openWorkspaceDB();
  const existing = input.id ? await db.get('files', input.id) : undefined;
  const cleanName = input.name.trim().replace(/[\\/]/g, '_') || 'untitled.py';
  const folder = input.folder;
  const now = Date.now();
  const id = existing?.id || `ws_${Math.random().toString(36).slice(2, 10)}`;
  const language = input.language || detectLanguageFromName(cleanName);

  // If renamed or moved, remove old OPFS entry
  if (existing && (existing.name !== cleanName || existing.folder !== folder)) {
    await removeOPFSFile(existing.folder, existing.name);
  }

  const wroteOpfs = await writeOPFSFile(folder, cleanName, input.content);
  const size = new Blob([input.content]).size;

  const meta: WorkspaceFileMeta = {
    id,
    scopeKey,
    name: cleanName,
    folder,
    path: `${folder}/${cleanName}`,
    language,
    size,
    createdAt: existing?.createdAt || now,
    modifiedAt: now,
    fallbackContent: wroteOpfs ? undefined : input.content,
    practiceProblemId: input.practiceProblemId ?? existing?.practiceProblemId,
    practiceOrderNum: input.practiceOrderNum ?? existing?.practiceOrderNum,
    practiceTitle: input.practiceTitle ?? existing?.practiceTitle,
  };

  await db.put('files', meta);

  if (scopeKey !== 'guest') {
    fetch(`/api/workspace/files/${encodeURIComponent(id)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', ...getActiveAuthHeaders() },
      credentials: 'include',
      body: JSON.stringify({
        name: cleanName,
        language,
        content: input.content,
        practiceProblemId: meta.practiceProblemId || null,
        practiceOrderNum: meta.practiceOrderNum ?? null,
        practiceTitle: meta.practiceTitle || null,
      }),
    }).catch(() => {});
  }

  return meta;
}

export async function renameWorkspaceFile(id: string, newName: string): Promise<WorkspaceFileMeta | null> {
  const current = await readWorkspaceFile(id);
  if (!current) return null;
  return saveWorkspaceFile({
    id: current.id,
    name: newName,
    folder: current.folder,
    language: detectLanguageFromName(newName) || current.language,
    content: current.content,
  });
}

export async function moveWorkspaceFile(id: string, targetFolder: WorkspaceFolder): Promise<WorkspaceFileMeta | null> {
  const current = await readWorkspaceFile(id);
  if (!current) return null;
  return saveWorkspaceFile({
    id: current.id,
    name: current.name,
    folder: targetFolder,
    language: current.language,
    content: current.content,
  });
}

export async function duplicateWorkspaceFile(id: string): Promise<WorkspaceFileMeta | null> {
  const current = await readWorkspaceFile(id);
  if (!current) return null;
  const dotIdx = current.name.lastIndexOf('.');
  const copyName =
    dotIdx > 0
      ? `${current.name.slice(0, dotIdx)}_copy${current.name.slice(dotIdx)}`
      : `${current.name}_copy`;
  return saveWorkspaceFile({
    name: copyName,
    folder: current.folder,
    language: current.language,
    content: current.content,
  });
}

export async function deleteWorkspaceFile(id: string): Promise<void> {
  const scopeKey = getActiveWorkspaceScope();
  const db = await openWorkspaceDB();
  const meta = await db.get('files', id);
  if (meta) {
    await removeOPFSFile(meta.folder, meta.name);
    await db.delete('files', id);
  }
  if (scopeKey !== 'guest') {
    fetch(`/api/workspace/files/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: getActiveAuthHeaders(),
      credentials: 'include',
    }).catch(() => {});
  }
}

export async function getWorkspaceStorageUsage(): Promise<{ usedBytes: number; quotaBytes: number }> {
  const files = await listWorkspaceFiles();
  const usedFiles = files.reduce((acc, f) => acc + (f.size || 0), 0);
  try {
    if (navigator?.storage?.estimate) {
      const est = await navigator.storage.estimate();
      return {
        usedBytes: usedFiles,
        quotaBytes: Math.min(est.quota || 500 * 1024 * 1024, 500 * 1024 * 1024),
      };
    }
  } catch {
    // ignore
  }
  return { usedBytes: usedFiles, quotaBytes: 500 * 1024 * 1024 };
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function getDefaultFileNameForLang(lang: LanguageId): string {
  return LANGUAGES[lang]?.defaultFileName || `untitled.${LANGUAGES[lang]?.extension || 'txt'}`;
}

export async function importFilesFromDisk(folder: WorkspaceFolder): Promise<WorkspaceFileMeta[]> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.multiple = true;
    input.accept = '.c,.cpp,.cc,.py,.js,.ts,.java,.go,.rs,.rb,.php,.sql,.sh,.html,.css,.txt';
    input.onchange = async () => {
      const picked = Array.from(input.files || []);
      const saved: WorkspaceFileMeta[] = [];
      for (const f of picked) {
        const content = await f.text();
        const meta = await saveWorkspaceFile({
          name: f.name,
          folder,
          language: detectLanguageFromName(f.name),
          content,
        });
        saved.push(meta);
      }
      resolve(saved);
    };
    input.click();
  });
}

export async function importFromFolderChromium(folder: WorkspaceFolder): Promise<WorkspaceFileMeta[]> {
  const picker = (window as unknown as {
    showDirectoryPicker?: (opts?: { mode?: 'read' | 'readwrite' }) => Promise<FileSystemDirectoryHandle>;
  }).showDirectoryPicker;
  if (!picker) {
    return importFilesFromDisk(folder);
  }
  const dirHandle = await picker({ mode: 'read' });
  const saved: WorkspaceFileMeta[] = [];
  for await (const [name, handle] of (dirHandle as unknown as { entries(): AsyncIterable<[string, FileSystemHandle]> }).entries()) {
    if (handle.kind === 'file') {
      const file = await (handle as FileSystemFileHandle).getFile();
      if (file.size > 1024 * 1024) continue;
      const content = await file.text();
      const meta = await saveWorkspaceFile({
        name,
        folder,
        language: detectLanguageFromName(name),
        content,
      });
      saved.push(meta);
    }
  }
  return saved;
}

export async function exportFileToDisk(file: WorkspaceFileWithContent): Promise<void> {
  const savePicker = (window as unknown as {
    showSaveFilePicker?: (opts?: { suggestedName?: string }) => Promise<FileSystemFileHandle>;
  }).showSaveFilePicker;
  if (savePicker) {
    const handle = await savePicker({ suggestedName: file.name });
    const writable = await handle.createWritable();
    await writable.write(file.content);
    await writable.close();
    return;
  }
  const blob = new Blob([file.content], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = file.name;
  a.click();
  URL.revokeObjectURL(url);
}

export async function getSavedExportDirHandle(): Promise<FileSystemDirectoryHandle | null> {
  const db = await openWorkspaceDB();
  const handle = await db.get('handles', `exportDir_${getActiveWorkspaceScope()}`);
  if (!handle) return null;
  try {
    const h = handle as unknown as {
      queryPermission?: (opts: { mode: string }) => Promise<string>;
      requestPermission?: (opts: { mode: string }) => Promise<string>;
    };
    const perm = await h.queryPermission?.({ mode: 'readwrite' });
    if (perm === 'granted') return handle;
    const req = await h.requestPermission?.({ mode: 'readwrite' });
    return req === 'granted' ? handle : null;
  } catch {
    return null;
  }
}

export async function exportAllAsZip(files: WorkspaceFileWithContent[]): Promise<void> {
  const zip = new JSZip();
  for (const f of files) {
    zip.file(f.path, f.content);
  }
  const blob = await zip.generateAsync({ type: 'blob' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'boxcode-workspace.zip';
  a.click();
  URL.revokeObjectURL(url);
}

export async function exportAllToFolderChromium(
  files: WorkspaceFileWithContent[],
  reuseSavedHandle = false
): Promise<'folder' | 'zip'> {
  const picker = (window as unknown as {
    showDirectoryPicker?: (opts?: { id?: string; mode?: string; startIn?: string }) => Promise<FileSystemDirectoryHandle>;
  }).showDirectoryPicker;
  if (!picker) {
    await exportAllAsZip(files);
    return 'zip';
  }

  let dirHandle: FileSystemDirectoryHandle | null = reuseSavedHandle
    ? await getSavedExportDirHandle()
    : null;
  if (!dirHandle) {
    dirHandle = await picker({
      id: 'boxcode-workspace-export',
      mode: 'readwrite',
      startIn: 'documents',
    });
  }

  for (const f of files) {
    const parts = f.path.split('/');
    let curr = dirHandle;
    for (let i = 0; i < parts.length - 1; i++) {
      curr = await curr.getDirectoryHandle(parts[i], { create: true });
    }
    const fh = await curr.getFileHandle(parts[parts.length - 1], { create: true });
    const writable = await fh.createWritable();
    await writable.write(f.content);
    await writable.close();
  }

  const db = await openWorkspaceDB();
  await db.put('handles', dirHandle, `exportDir_${getActiveWorkspaceScope()}`);
  return 'folder';
}
