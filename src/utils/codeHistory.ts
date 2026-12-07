export interface CodeSnapshot {
  id: string;
  tabId: string;
  language: string;
  code: string;
  label: string;
  savedAt: number;
}

const DB_NAME = 'boxcode_history_v1';
const STORE = 'snapshots';
const MAX_PER_TAB = 50;

function openHistoryDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) {
        const os = db.createObjectStore(STORE, { keyPath: 'id' });
        os.createIndex('tabId', 'tabId', { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function saveCodeSnapshot(
  tabId: string,
  language: string,
  code: string,
  label = 'Auto-save'
): Promise<void> {
  if (typeof indexedDB === 'undefined' || !code.trim()) return;
  try {
    const existing = await listCodeSnapshots(tabId);
    if (existing[0] && existing[0].code === code) return; // avoid duplicate snapshot

    const db = await openHistoryDb();
    const snap: CodeSnapshot = {
      id: `${tabId}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      tabId,
      language,
      code,
      label,
      savedAt: Date.now(),
    };
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).put(snap);
      if (existing.length >= MAX_PER_TAB) {
        const toDelete = existing.slice(MAX_PER_TAB - 1);
        for (const old of toDelete) {
          tx.objectStore(STORE).delete(old.id);
        }
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
    db.close();
  } catch {
    // ignore IndexedDB quota errors
  }
}

export async function listCodeSnapshots(tabId: string): Promise<CodeSnapshot[]> {
  if (typeof indexedDB === 'undefined') return [];
  try {
    const db = await openHistoryDb();
    const list = await new Promise<CodeSnapshot[]>((resolve) => {
      const tx = db.transaction(STORE, 'readonly');
      const idx = tx.objectStore(STORE).index('tabId');
      const req = idx.getAll(tabId);
      req.onsuccess = () => resolve((req.result as CodeSnapshot[]) || []);
      req.onerror = () => resolve([]);
    });
    db.close();
    return list.sort((a, b) => b.savedAt - a.savedAt);
  } catch {
    return [];
  }
}
