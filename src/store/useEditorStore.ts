import { create } from 'zustand';
import { LANGUAGES, type LanguageId } from '../data/languages';
import type { StarterTemplate } from '../data/templates';
import type { ThemePalette } from '../data/themes';

export type ThemeSetting = 'auto' | 'dark' | 'light' | 'high-contrast';
export type ResolvedTheme = 'dark' | 'light' | 'high-contrast';

export interface RunHistoryItem {
  id: string;
  stdout: string;
  stderr: string;
  exitCode: number;
  execTimeMs: number;
  timestamp: number;
  stage: 'compile' | 'run';
  stdinUsed: string;
}

export interface EditorTab {
  id: string;
  language: LanguageId;
  title: string;
  code: string;
  htmlCode: string;
  cssCode: string;
  jsCode: string;
  webSubTab: 'html' | 'css' | 'js';
  stdin: string;
  history: RunHistoryItem[];
  roomCode?: string;
  parentShareId?: string;
  expectedStdout?: string;
  workspaceFileId?: string;
  workspaceFolder?: 'lab' | 'practice' | 'drafts' | 'shared';
  practiceProblemId?: string;
  practiceOrderNum?: number;
  practiceTitle?: string;
  isFromShare?: boolean;
  dirty?: boolean;
  savedBadgeAt?: number;
}

const STORAGE_KEY = 'boxcode_state_v1';
const MAX_TABS = 10;
const MAX_HISTORY = 10;

function createTab(language: LanguageId, overrides?: Partial<EditorTab>): EditorTab {
  const meta = LANGUAGES[language];
  return {
    id: `tab_${Math.random().toString(36).slice(2, 9)}`,
    language,
    title: meta.defaultFileName,
    code: meta.starterCode,
    htmlCode: meta.starterHtml || '',
    cssCode: meta.starterCss || '',
    jsCode: meta.starterJs || '',
    webSubTab: 'html',
    stdin: '',
    history: [],
    ...overrides,
  };
}

interface PersistedState {
  tabs: EditorTab[];
  activeTabIndex: number;
  theme: ThemeSetting;
  customPalette: ThemePalette | null;
  fontSize: number;
  lastSavedAt: number;
}

function loadInitialState(): PersistedState {
  const defaultFontSize = typeof window !== 'undefined' && window.innerWidth < 768 ? 14 : 15;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<PersistedState>;
      if (Array.isArray(parsed.tabs) && parsed.tabs.length > 0) {
        return {
          tabs: parsed.tabs.slice(0, MAX_TABS),
          activeTabIndex: Math.min(parsed.activeTabIndex ?? 0, parsed.tabs.length - 1),
          theme: parsed.theme || 'dark',
          customPalette: parsed.customPalette || null,
          fontSize: Math.min(20, Math.max(12, parsed.fontSize || defaultFontSize)),
          lastSavedAt: parsed.lastSavedAt || Date.now(),
        };
      }
    }
  } catch {
    // ignore corrupted localStorage
  }

  return {
    tabs: [createTab('c'), createTab('python'), createTab('js')],
    activeTabIndex: 0,
    theme: 'dark',
    customPalette: null,
    fontSize: defaultFontSize,
    lastSavedAt: Date.now(),
  };
}

export function resolveTheme(setting: ThemeSetting): ResolvedTheme {
  if (setting === 'auto') {
    if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: light)').matches) {
      return 'light';
    }
    return 'dark';
  }
  return setting;
}

export interface PracticeBridgeContext {
  problemId: string;
  orderNum: number;
  title: string;
  level: string;
  topic: string;
  description: string;
  language: LanguageId;
  optimalTime?: string;
  visibleTestCases: Array<{ stdin: string; expected_stdout: string }>;
}

interface EditorStore extends PersistedState {
  practiceContext: PracticeBridgeContext | null;
  setActiveTabIndex: (index: number) => void;
  selectOrAddLanguageTab: (lang: LanguageId) => void;
  addTab: (lang: LanguageId, overrides?: Partial<EditorTab>) => boolean;
  closeTab: (index: number) => void;
  renameTab: (index: number, title: string) => void;
  duplicateTab: (index: number) => boolean;
  switchActiveLanguage: (lang: LanguageId) => void;
  clearHistory: (tabId: string) => void;
  updateActiveCode: (code: string) => void;
  markTabSavedToWorkspace: (index: number, meta: { id: string; folder: 'lab' | 'practice' | 'drafts' | 'shared'; name: string }) => void;
  updateActiveWebCode: (part: 'htmlCode' | 'cssCode' | 'jsCode', val: string) => void;
  setActiveWebSubTab: (sub: 'html' | 'css' | 'js') => void;
  setActiveStdin: (stdin: string) => void;
  pushRunResult: (tabId: string, item: RunHistoryItem) => void;
  applyTemplate: (tpl: StarterTemplate) => void;
  forkSnippet: (data: {
    language: LanguageId;
    title: string;
    code: string;
    htmlCode?: string;
    cssCode?: string;
    jsCode?: string;
    parentShareId?: string;
    expectedStdout?: string;
  }) => void;
  upsertRoomTab: (data: {
    roomCode: string;
    language: LanguageId;
    code: string;
    htmlCode?: string;
    cssCode?: string;
    jsCode?: string;
  }) => void;
  loadPracticeProblem: (ctx: PracticeBridgeContext, code: string) => void;
  clearPracticeContext: () => void;
  setTheme: (theme: ThemeSetting) => void;
  setCustomPalette: (palette: ThemePalette | null) => void;
  setFontSize: (size: number) => void;
  persistNow: () => void;
}

const initial = loadInitialState();

function saveToStorage(state: PersistedState): number {
  const now = Date.now();
  try {
    const payload: PersistedState = {
      tabs: state.tabs,
      activeTabIndex: state.activeTabIndex,
      theme: state.theme,
      customPalette: state.customPalette,
      fontSize: state.fontSize,
      lastSavedAt: now,
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // ignore storage quota errors
  }
  return now;
}

export const useEditorStore = create<EditorStore>((set, get) => ({
  ...initial,
  practiceContext: null,

  persistNow: () => {
    const s = get();
    const lastSavedAt = saveToStorage(s);
    set({ lastSavedAt });
  },

  setActiveTabIndex: (index) => {
    const { tabs } = get();
    const clamped = Math.max(0, Math.min(index, tabs.length - 1));
    set({ activeTabIndex: clamped });
    saveToStorage({ ...get(), activeTabIndex: clamped });
  },

  selectOrAddLanguageTab: (lang) => {
    const { tabs } = get();
    const existingIdx = tabs.findIndex((t) => t.language === lang && !t.roomCode);
    if (existingIdx !== -1) {
      set({ activeTabIndex: existingIdx });
      return;
    }
    if (tabs.length < MAX_TABS) {
      const nextTabs = [...tabs, createTab(lang)];
      set({ tabs: nextTabs, activeTabIndex: nextTabs.length - 1 });
      saveToStorage(get());
    } else {
      // Replace the current tab's language if at 5-tab max
      const idx = get().activeTabIndex;
      const nextTabs = tabs.map((t, i) => (i === idx ? createTab(lang) : t));
      set({ tabs: nextTabs });
      saveToStorage(get());
    }
  },

  addTab: (lang, overrides) => {
    const { tabs } = get();
    if (tabs.length >= MAX_TABS) return false;
    const nextTabs = [...tabs, createTab(lang, overrides)];
    set({ tabs: nextTabs, activeTabIndex: nextTabs.length - 1 });
    saveToStorage(get());
    return true;
  },

  closeTab: (index) => {
    const { tabs, activeTabIndex } = get();
    if (tabs.length <= 1) return;
    const nextTabs = tabs.filter((_, i) => i !== index);
    const nextIndex = Math.min(
      activeTabIndex >= index && activeTabIndex > 0 ? activeTabIndex - 1 : activeTabIndex,
      nextTabs.length - 1
    );
    set({ tabs: nextTabs, activeTabIndex: nextIndex });
    saveToStorage(get());
  },

  renameTab: (index, title) => {
    const clean = title.trim();
    if (!clean) return;
    const { tabs } = get();
    const nextTabs = tabs.map((t, i) => (i === index ? { ...t, title: clean.slice(0, 40) } : t));
    set({ tabs: nextTabs });
    saveToStorage(get());
  },

  duplicateTab: (index) => {
    const { tabs } = get();
    if (tabs.length >= MAX_TABS) return false;
    const src = tabs[index];
    if (!src) return false;
    const copy: EditorTab = {
      ...src,
      id: `tab_${Math.random().toString(36).slice(2, 9)}`,
      title: `${src.title} (copy)`.slice(0, 40),
      history: [],
    };
    const nextTabs = [...tabs, copy];
    set({ tabs: nextTabs, activeTabIndex: nextTabs.length - 1 });
    saveToStorage(get());
    return true;
  },

  switchActiveLanguage: (lang) => {
    const { tabs, activeTabIndex } = get();
    const curr = tabs[activeTabIndex];
    if (!curr || curr.language === lang) return;
    const prevStarter = LANGUAGES[curr.language]?.starterCode?.trim() || '';
    const isStarterUntouched = curr.code.trim() === '' || curr.code.trim() === prevStarter;
    const meta = LANGUAGES[lang];
    const nextTabs = tabs.map((t, i) =>
      i === activeTabIndex
        ? {
            ...t,
            language: lang,
            title: meta.defaultFileName,
            code: isStarterUntouched ? meta.starterCode : t.code,
            htmlCode: t.htmlCode || meta.starterHtml || '',
            cssCode: t.cssCode || meta.starterCss || '',
            jsCode: t.jsCode || meta.starterJs || '',
          }
        : t
    );
    set({ tabs: nextTabs });
    saveToStorage(get());
  },

  clearHistory: (tabId) => {
    const { tabs } = get();
    const nextTabs = tabs.map((t) => (t.id === tabId ? { ...t, history: [] } : t));
    set({ tabs: nextTabs });
    saveToStorage(get());
  },

  updateActiveCode: (code) => {
    const { tabs, activeTabIndex } = get();
    const nextTabs = tabs.map((t, i) => (i === activeTabIndex ? { ...t, code, dirty: true } : t));
    set({ tabs: nextTabs });
  },

  markTabSavedToWorkspace: (index, meta) => {
    const { tabs } = get();
    const now = Date.now();
    const nextTabs = tabs.map((t, i) =>
      i === index
        ? {
            ...t,
            title: meta.name,
            workspaceFileId: meta.id,
            workspaceFolder: meta.folder,
            dirty: false,
            savedBadgeAt: now,
          }
        : t
    );
    set({ tabs: nextTabs });
    saveToStorage(get());
    window.setTimeout(() => {
      const currTabs = get().tabs;
      const cleared = currTabs.map((t) =>
        t.workspaceFileId === meta.id && t.savedBadgeAt === now
          ? { ...t, savedBadgeAt: undefined }
          : t
      );
      set({ tabs: cleared });
    }, 2000);
  },

  updateActiveWebCode: (part, val) => {
    const { tabs, activeTabIndex } = get();
    const nextTabs = tabs.map((t, i) => (i === activeTabIndex ? { ...t, [part]: val } : t));
    set({ tabs: nextTabs });
  },

  setActiveWebSubTab: (sub) => {
    const { tabs, activeTabIndex } = get();
    const nextTabs = tabs.map((t, i) => (i === activeTabIndex ? { ...t, webSubTab: sub } : t));
    set({ tabs: nextTabs });
  },

  setActiveStdin: (stdin) => {
    const { tabs, activeTabIndex } = get();
    const nextTabs = tabs.map((t, i) => (i === activeTabIndex ? { ...t, stdin } : t));
    set({ tabs: nextTabs });
  },

  pushRunResult: (tabId, item) => {
    const { tabs } = get();
    const nextTabs = tabs.map((t) => {
      if (t.id !== tabId) return t;
      return {
        ...t,
        history: [item, ...t.history].slice(0, MAX_HISTORY),
      };
    });
    set({ tabs: nextTabs });
    saveToStorage(get());
  },

  applyTemplate: (tpl) => {
    const { tabs, activeTabIndex } = get();
    const newTab = createTab(tpl.language, {
      title: tpl.title,
      code: tpl.code,
      htmlCode: tpl.htmlCode || '',
      cssCode: tpl.cssCode || '',
      jsCode: tpl.jsCode || '',
      stdin: tpl.stdin || '',
    });

    if (tabs.length < MAX_TABS) {
      const nextTabs = [...tabs, newTab];
      set({ tabs: nextTabs, activeTabIndex: nextTabs.length - 1 });
    } else {
      const nextTabs = tabs.map((t, i) => (i === activeTabIndex ? newTab : t));
      set({ tabs: nextTabs });
    }
    saveToStorage(get());
  },

  forkSnippet: (data) => {
    const { tabs, activeTabIndex } = get();
    const newTab = createTab(data.language, {
      title: data.title || LANGUAGES[data.language].defaultFileName,
      code: data.code,
      htmlCode: data.htmlCode || '',
      cssCode: data.cssCode || '',
      jsCode: data.jsCode || '',
      parentShareId: data.parentShareId,
      expectedStdout: data.expectedStdout,
      isFromShare: true,
    });

    if (tabs.length < MAX_TABS) {
      const nextTabs = [...tabs, newTab];
      set({ tabs: nextTabs, activeTabIndex: nextTabs.length - 1 });
    } else {
      const nextTabs = tabs.map((t, i) => (i === activeTabIndex ? newTab : t));
      set({ tabs: nextTabs });
    }
    saveToStorage(get());
  },

  upsertRoomTab: ({ roomCode, language, code, htmlCode, cssCode, jsCode }) => {
    const { tabs } = get();
    const idx = tabs.findIndex((t) => t.roomCode === roomCode);
    if (idx !== -1) {
      const nextTabs = tabs.map((t, i) =>
        i === idx
          ? {
              ...t,
              language,
              title: `${roomCode} · ${LANGUAGES[language].shortLabel}`,
              code,
              htmlCode: htmlCode ?? t.htmlCode,
              cssCode: cssCode ?? t.cssCode,
              jsCode: jsCode ?? t.jsCode,
            }
          : t
      );
      set({ tabs: nextTabs, activeTabIndex: idx });
    } else {
      const newTab = createTab(language, {
        roomCode,
        title: `${roomCode} · ${LANGUAGES[language].shortLabel}`,
        code,
        htmlCode: htmlCode || '',
        cssCode: cssCode || '',
        jsCode: jsCode || '',
      });
      const nextTabs =
        tabs.length < MAX_TABS ? [...tabs, newTab] : [...tabs.slice(0, MAX_TABS - 1), newTab];
      set({ tabs: nextTabs, activeTabIndex: nextTabs.length - 1 });
    }
    saveToStorage(get());
  },

  loadPracticeProblem: (ctx, code) => {
    const { tabs, activeTabIndex } = get();
    const firstStdin = ctx.visibleTestCases[0]?.stdin ?? '';
    const firstExpected = ctx.visibleTestCases[0]?.expected_stdout ?? '';
    const existingIdx = tabs.findIndex((t) => t.title.startsWith(`#${ctx.orderNum} `));
    const newTab = createTab(ctx.language, {
      title: `#${ctx.orderNum} ${ctx.title.slice(0, 18)}`,
      code,
      stdin: firstStdin,
      expectedStdout: firstExpected,
      practiceProblemId: ctx.problemId,
      practiceOrderNum: ctx.orderNum,
      practiceTitle: ctx.title,
    });
    if (existingIdx !== -1) {
      const nextTabs = tabs.map((t, i) => (i === existingIdx ? { ...t, language: ctx.language, code, stdin: firstStdin, expectedStdout: firstExpected } : t));
      set({ tabs: nextTabs, activeTabIndex: existingIdx, practiceContext: ctx });
    } else if (tabs.length < MAX_TABS) {
      const nextTabs = [...tabs, newTab];
      set({ tabs: nextTabs, activeTabIndex: nextTabs.length - 1, practiceContext: ctx });
    } else {
      const nextTabs = tabs.map((t, i) => (i === activeTabIndex ? newTab : t));
      set({ tabs: nextTabs, practiceContext: ctx });
    }
    saveToStorage(get());
  },

  clearPracticeContext: () => set({ practiceContext: null }),

  setTheme: (theme) => {
    set({ theme, customPalette: null });
    saveToStorage(get());
  },

  setCustomPalette: (palette) => {
    set({ customPalette: palette, theme: palette ? (palette.isLight ? 'light' : 'dark') : get().theme });
    saveToStorage(get());
  },

  setFontSize: (size) => {
    const clamped = Math.min(20, Math.max(12, size));
    set({ fontSize: clamped });
    saveToStorage(get());
  },
}));
