import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import { useAuthStore } from '../store/useAuthStore';

export type WorkspaceFolder = 'lab' | 'practice' | 'drafts' | 'shared';

export interface WorkspaceFileMeta {
  id: string;
  scopeKey?: string;
  name: string;
  folder: WorkspaceFolder;
  path: string; // e.g. lab/exp1.c
  language: string;
  size: number;
  createdAt: number;
  modifiedAt: number;
  fallbackContent?: string;
  practiceProblemId?: string;
  practiceOrderNum?: number;
  practiceTitle?: string;
}

export interface WorkspaceMetaSettings {
  passcodeHash: string;
  createdAt: number;
  failedAttempts?: number;
  lockedUntil?: number;
}

interface WorkspaceDBSchema extends DBSchema {
  settings: {
    key: string;
    value: WorkspaceMetaSettings;
  };
  files: {
    key: string;
    value: WorkspaceFileMeta;
  };
  handles: {
    key: string;
    value: FileSystemDirectoryHandle;
  };
}

let dbPromise: Promise<IDBPDatabase<WorkspaceDBSchema>> | null = null;

export function getActiveWorkspaceScope(): string {
  const user = useAuthStore.getState().user;
  return user?.id || 'guest';
}

export function getActiveAuthHeaders(): Record<string, string> {
  return useAuthStore.getState().authHeaders();
}

export function openWorkspaceDB(): Promise<IDBPDatabase<WorkspaceDBSchema>> {
  if (!dbPromise) {
    dbPromise = openDB<WorkspaceDBSchema>('boxcode-workspace', 1, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('settings')) {
          db.createObjectStore('settings');
        }
        if (!db.objectStoreNames.contains('files')) {
          db.createObjectStore('files', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('handles')) {
          db.createObjectStore('handles');
        }
      },
    });
  }
  return dbPromise;
}
