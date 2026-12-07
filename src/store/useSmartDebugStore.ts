import { create } from 'zustand';
import {
  detectRuntimeCapabilities,
  runPredictiveAnalysis,
  type PredictiveWarning,
} from '../utils/smartDebug';

const SMART_PREFS_KEY = 'boxcode_smart_prefs_v1';
const IDB_NAME = 'boxcode_models_v1';
const IDB_STORE = 'packs';

interface SmartPrefs {
  smartDebugInstalled: boolean;
  smartDebugVersion: string | null;
  offlinePythonInstalled: boolean;
  useOfflineRuntime: boolean;
  ocrInstalled: boolean;
  audioFeedbackEnabled: boolean;
  dismissedSmartPrompt: boolean;
  dismissedCDebugPrompt: boolean;
  dismissedOfflinePyPrompt: boolean;
}

function loadSmartPrefs(): SmartPrefs {
  try {
    const raw = localStorage.getItem(SMART_PREFS_KEY);
    if (raw) {
      return {
        smartDebugInstalled: false,
        smartDebugVersion: null,
        offlinePythonInstalled: false,
        useOfflineRuntime: false,
        ocrInstalled: false,
        audioFeedbackEnabled: false,
        dismissedSmartPrompt: false,
        dismissedCDebugPrompt: false,
        dismissedOfflinePyPrompt: false,
        ...JSON.parse(raw),
      };
    }
  } catch {
    // ignore
  }
  return {
    smartDebugInstalled: false,
    smartDebugVersion: null,
    offlinePythonInstalled: false,
    useOfflineRuntime: false,
    ocrInstalled: false,
    audioFeedbackEnabled: false,
    dismissedSmartPrompt: false,
    dismissedCDebugPrompt: false,
    dismissedOfflinePyPrompt: false,
  };
}

function saveSmartPrefs(prefs: SmartPrefs) {
  try {
    localStorage.setItem(SMART_PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // ignore
  }
}

async function putPackInIndexedDb(key: string, data: unknown): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  return new Promise((resolve) => {
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE);
      }
    };
    req.onsuccess = () => {
      const db = req.result;
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(data, key);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => resolve();
    };
    req.onerror = () => resolve();
  });
}

async function deletePackFromIndexedDb(key: string): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  return new Promise((resolve) => {
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE);
      }
    };
    req.onsuccess = () => {
      const db = req.result;
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).delete(key);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => resolve();
    };
    req.onerror = () => resolve();
  });
}

export type ActivePromptBanner = 'smart_debug' | 'try_c_debug' | 'offline_python' | null;

interface SmartDebugStore extends SmartPrefs {
  isInstallingSmart: boolean;
  backendLabel: string;
  warnings: PredictiveWarning[];
  dismissedWarningIds: string[];
  activePrompt: ActivePromptBanner;

  analyzeCode: (code: string, language: string) => void;
  dismissWarning: (id: string) => void;
  installSmartDebug: () => Promise<void>;
  uninstallSmartDebug: () => Promise<void>;
  markOfflinePythonInstalled: (enabled: boolean) => void;
  setUseOfflineRuntime: (enabled: boolean) => void;
  markOcrInstalled: () => void;
  setAudioFeedbackEnabled: (enabled: boolean) => void;
  triggerPromptAfterRun: (opts: { language: string; hasError: boolean }) => void;
  dismissPrompt: (which: Exclude<ActivePromptBanner, null>) => void;
}

const init = loadSmartPrefs();

export const useSmartDebugStore = create<SmartDebugStore>((set, get) => ({
  ...init,
  isInstallingSmart: false,
  backendLabel: detectRuntimeCapabilities().label,
  warnings: [],
  dismissedWarningIds: [],
  activePrompt: null,

  analyzeCode: (code, language) => {
    const s = get();
    // Run predictive scan automatically once Smart Debug is installed (or lightweight pre-check)
    if (!s.smartDebugInstalled) {
      set({ warnings: [] });
      return;
    }
    const found = runPredictiveAnalysis(code, language).filter(
      (w) => !s.dismissedWarningIds.includes(w.id)
    );
    set({ warnings: found });
  },

  dismissWarning: (id) => {
    set((st) => ({
      dismissedWarningIds: [...st.dismissedWarningIds, id],
      warnings: st.warnings.filter((w) => w.id !== id),
    }));
  },

  installSmartDebug: async () => {
    set({ isInstallingSmart: true });
    try {
      const res = await fetch('/api/smart-debug/pack');
      const pack = res.ok
        ? await res.json()
        : { version: '2.1.0', patternCount: 47, offlineFallback: true };
      await putPackInIndexedDb('smart_debug_v2', pack);
      const next: SmartPrefs = {
        ...get(),
        smartDebugInstalled: true,
        smartDebugVersion: pack.version || '2.1.0',
      };
      saveSmartPrefs(next);
      set({
        smartDebugInstalled: true,
        smartDebugVersion: pack.version || '2.1.0',
        isInstallingSmart: false,
        activePrompt: null,
      });
    } catch {
      set({ isInstallingSmart: false });
    }
  },

  uninstallSmartDebug: async () => {
    await deletePackFromIndexedDb('smart_debug_v2');
    const next: SmartPrefs = {
      ...get(),
      smartDebugInstalled: false,
      smartDebugVersion: null,
    };
    saveSmartPrefs(next);
    set({
      smartDebugInstalled: false,
      smartDebugVersion: null,
      warnings: [],
    });
  },

  markOfflinePythonInstalled: (enabled) => {
    const next: SmartPrefs = {
      ...get(),
      offlinePythonInstalled: true,
      useOfflineRuntime: enabled,
    };
    saveSmartPrefs(next);
    set({ offlinePythonInstalled: true, useOfflineRuntime: enabled, activePrompt: null });
  },

  setUseOfflineRuntime: (enabled) => {
    const next: SmartPrefs = { ...get(), useOfflineRuntime: enabled };
    saveSmartPrefs(next);
    set({ useOfflineRuntime: enabled });
  },

  markOcrInstalled: () => {
    const next: SmartPrefs = { ...get(), ocrInstalled: true };
    saveSmartPrefs(next);
    set({ ocrInstalled: true });
  },

  setAudioFeedbackEnabled: (enabled) => {
    const next: SmartPrefs = { ...get(), audioFeedbackEnabled: enabled };
    saveSmartPrefs(next);
    set({ audioFeedbackEnabled: enabled });
  },

  triggerPromptAfterRun: ({ language, hasError }) => {
    const s = get();
    if (hasError && !s.smartDebugInstalled && !s.dismissedSmartPrompt) {
      set({ activePrompt: 'smart_debug' });
      return;
    }
    if ((language === 'c' || language === 'cpp') && !s.dismissedCDebugPrompt) {
      set({ activePrompt: 'try_c_debug' });
      return;
    }
    if (language === 'python' && !s.offlinePythonInstalled && !s.dismissedOfflinePyPrompt) {
      set({ activePrompt: 'offline_python' });
    }
  },

  dismissPrompt: (which) => {
    const s = get();
    const next: SmartPrefs = {
      ...s,
      dismissedSmartPrompt: which === 'smart_debug' ? true : s.dismissedSmartPrompt,
      dismissedCDebugPrompt: which === 'try_c_debug' ? true : s.dismissedCDebugPrompt,
      dismissedOfflinePyPrompt: which === 'offline_python' ? true : s.dismissedOfflinePyPrompt,
    };
    saveSmartPrefs(next);
    set({
      activePrompt: null,
      dismissedSmartPrompt: next.dismissedSmartPrompt,
      dismissedCDebugPrompt: next.dismissedCDebugPrompt,
      dismissedOfflinePyPrompt: next.dismissedOfflinePyPrompt,
    });
  },
}));
