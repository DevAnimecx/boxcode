import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Code2,
  FileCode2,
  FolderLock,
  Layers,
  Search,
  Sparkles,
  Terminal,
  Users,
  X,
} from 'lucide-react';
import { LANGUAGES, LANGUAGE_LIST, type LanguageId } from '../data/languages';
import { STARTER_TEMPLATES } from '../data/templates';
import { useEditorStore } from '../store/useEditorStore';
import { navigate } from '../utils/router';

interface PracticeSummary {
  id: string;
  orderNum: number;
  title: string;
  level: 'L1' | 'L2' | 'L3' | 'L4';
  levelName?: string;
  topic: string;
  pattern?: string;
  solved?: boolean;
}

interface PaletteEntry {
  id: string;
  group: 'Platform' | 'Languages' | 'Problems' | 'Templates';
  title: string;
  subtitle: string;
  badge?: string;
  badgeColor?: string;
  keywords: string;
  onSelect: () => void;
  secondaryLabel?: string;
  onSecondary?: () => void;
}

let cachedProblems: PracticeSummary[] | null = null;

export function openCommandPalette() {
  window.dispatchEvent(new CustomEvent('boxcode:open-palette'));
}

export function CommandPalette() {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [problems, setProblems] = useState<PracticeSummary[]>(cachedProblems || []);
  const inputRef = useRef<HTMLInputElement>(null);

  const addTab = useEditorStore((s) => s.addTab);
  const applyTemplate = useEditorStore((s) => s.applyTemplate);
  const loadPracticeProblem = useEditorStore((s) => s.loadPracticeProblem);
  const activeTabLanguage = useEditorStore(
    (s) => s.tabs[s.activeTabIndex]?.language || 'python'
  );

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpen((prev) => !prev);
      } else if (e.key === 'Escape') {
        setOpen(false);
      }
    };
    const onOpenEvt = () => setOpen(true);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('boxcode:open-palette', onOpenEvt);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('boxcode:open-palette', onOpenEvt);
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setSelectedIndex(0);
    setTimeout(() => inputRef.current?.focus(), 10);

    if (!cachedProblems) {
      fetch('/api/practice')
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          if (Array.isArray(d?.problems)) {
            cachedProblems = d.problems;
            setProblems(d.problems);
          }
        })
        .catch(() => {});
    }
  }, [open]);

  const openProblemInCompiler = async (problemId: string) => {
    try {
      const res = await fetch(`/api/practice/${encodeURIComponent(problemId)}`);
      if (!res.ok) {
        navigate(`/practice/${problemId}`);
        setOpen(false);
        return;
      }
      const p = await res.json();
      if (p?.id) {
        const starterMap: Record<string, string> = p.starterCodeMap || {};
        const lang: LanguageId =
          starterMap[activeTabLanguage]
            ? activeTabLanguage
            : starterMap.python
              ? 'python'
              : (p.language as LanguageId) || 'js';
        loadPracticeProblem(
          {
            problemId: p.id,
            orderNum: p.orderNum,
            title: p.title,
            level: p.level || 'L1',
            topic: p.topic || 'Arrays',
            description: p.description || '',
            language: lang,
            optimalTime: p.complexity?.time,
            visibleTestCases: (p.visibleTestCases || []).map(
              (tc: { stdin?: string; input?: string; expectedOutput?: string; expected_stdout?: string }) => ({
                stdin: tc.stdin ?? tc.input ?? '',
                expected_stdout: tc.expected_stdout ?? tc.expectedOutput ?? '',
              })
            ),
          },
          starterMap[lang] || p.starter || ''
        );
        navigate('/editor');
        setOpen(false);
      }
    } catch {
      navigate(`/practice/${problemId}`);
      setOpen(false);
    }
  };

  const entries = useMemo<PaletteEntry[]>(() => {
    const q = query.trim().toLowerCase();

    const platformEntries: PaletteEntry[] = [
      {
        id: 'nav-compiler',
        group: 'Platform',
        title: 'Compiler IDE',
        subtitle: 'Write, run, debug & inspect Big-O across 15 languages',
        badge: 'IDE',
        badgeColor: 'text-indigo-300 bg-indigo-500/15 border-indigo-500/30',
        keywords: 'compiler editor ide code run debug terminal',
        onSelect: () => {
          navigate('/editor');
          setOpen(false);
        },
      },
      {
        id: 'nav-practice',
        group: 'Platform',
        title: 'Practice Arena (508 Problems)',
        subtitle: 'L1–L4 coding interview problems with multi-language judging',
        badge: '508',
        badgeColor: 'text-emerald-300 bg-emerald-500/15 border-emerald-500/30',
        keywords: 'practice problems interview leetcode dsa l1 l2 l3 l4',
        onSelect: () => {
          navigate('/practice');
          setOpen(false);
        },
      },
      {
        id: 'nav-workspace',
        group: 'Platform',
        title: 'Encrypted Workspace Vault',
        subtitle: 'Offline files, folders, and 1-PIN encrypted local storage',
        badge: 'Vault',
        badgeColor: 'text-amber-300 bg-amber-500/15 border-amber-500/30',
        keywords: 'workspace vault files folders pin storage',
        onSelect: () => {
          navigate('/workspace');
          setOpen(false);
        },
      },
      {
        id: 'nav-templates',
        group: 'Platform',
        title: 'Starter Templates',
        subtitle: 'Instant boilerplate files across languages',
        badge: 'Templates',
        badgeColor: 'text-sky-300 bg-sky-500/15 border-sky-500/30',
        keywords: 'templates starter boilerplate snippets',
        onSelect: () => {
          navigate('/templates');
          setOpen(false);
        },
      },
      {
        id: 'nav-room',
        group: 'Platform',
        title: 'Collaborative Live Rooms',
        subtitle: 'Create or join a 6-character classroom coding room',
        badge: 'Live',
        badgeColor: 'text-violet-300 bg-violet-500/15 border-violet-500/30',
        keywords: 'room classroom live collab teacher student',
        onSelect: () => {
          navigate('/room');
          setOpen(false);
        },
      },
      {
        id: 'nav-status',
        group: 'Platform',
        title: 'System Status & Runtimes',
        subtitle: 'Check live compiler binaries, Supabase DB, and uptime',
        badge: 'Health',
        badgeColor: 'text-emerald-300 bg-emerald-500/15 border-emerald-500/30',
        keywords: 'status health runtimes diagnostics supabase postgres auth',
        onSelect: () => {
          navigate('/status');
          setOpen(false);
        },
      },
    ];

    const languageEntries: PaletteEntry[] = LANGUAGE_LIST.map((meta) => {
      return {
        id: `lang-${meta.id}`,
        group: 'Languages',
        title: `New ${meta.label} Tab in Compiler`,
        subtitle: `.${meta.extension} · ${meta.defaultFileName}`,
        badge: `.${meta.extension}`,
        badgeColor: 'text-indigo-300 bg-indigo-500/15 border-indigo-500/30',
        keywords: `${meta.label} ${meta.shortLabel} ${meta.id} ${meta.extension} compiler language`,
        onSelect: () => {
          addTab(meta.id);
          navigate('/editor');
          setOpen(false);
        },
      };
    });

    const templateEntries: PaletteEntry[] = STARTER_TEMPLATES.map((tpl) => {
      const meta = LANGUAGES[tpl.language];
      return {
        id: `tpl-${tpl.id}`,
        group: 'Templates',
        title: tpl.title,
        subtitle: tpl.description,
        badge: meta.shortLabel,
        badgeColor: 'text-sky-300 bg-sky-500/15 border-sky-500/30',
        keywords: `${tpl.title} ${tpl.description} ${meta.label} template`,
        onSelect: () => {
          applyTemplate(tpl);
          navigate('/editor');
          setOpen(false);
        },
      };
    });

    const problemEntries: PaletteEntry[] = problems.map((p) => ({
      id: `prob-${p.id}`,
      group: 'Problems',
      title: `#${p.orderNum} · ${p.title}`,
      subtitle: `${p.topic}${p.pattern ? ` · ${p.pattern}` : ''} · ${p.level}${p.solved ? ' · Solved' : ''}`,
      badge: p.level,
      badgeColor:
        p.level === 'L1'
          ? 'text-emerald-300 bg-emerald-500/15 border-emerald-500/30'
          : p.level === 'L2'
            ? 'text-sky-300 bg-sky-500/15 border-sky-500/30'
            : p.level === 'L3'
              ? 'text-amber-300 bg-amber-500/15 border-amber-500/30'
              : 'text-rose-300 bg-rose-500/15 border-rose-500/30',
      keywords: `#${p.orderNum} ${p.orderNum} ${p.title} ${p.topic} ${p.pattern || ''} ${p.level} practice problem`,
      onSelect: () => {
        navigate(`/practice/${p.id}`);
        setOpen(false);
      },
      secondaryLabel: 'In Compiler',
      onSecondary: () => {
        openProblemInCompiler(p.id);
      },
    }));

    const all = [...platformEntries, ...languageEntries, ...templateEntries, ...problemEntries];
    if (!q) {
      return [...platformEntries, ...languageEntries.slice(0, 6), ...problemEntries.slice(0, 8)];
    }

    const tokens = q.split(/\s+/).filter(Boolean);
    const scored = all
      .map((item) => {
        const hay = `${item.title} ${item.subtitle} ${item.keywords}`.toLowerCase();
        if (!tokens.every((t) => hay.includes(t))) return null;
        let score = 0;
        if (item.title.toLowerCase().startsWith(q)) score += 100;
        else if (item.title.toLowerCase().includes(q)) score += 50;
        if (item.keywords.toLowerCase().includes(`#${q.replace(/^#/, '')} `)) score += 80;
        if (item.group === 'Platform') score += 20;
        return { item, score };
      })
      .filter(Boolean) as Array<{ item: PaletteEntry; score: number }>;

    scored.sort((a, b) => b.score - a.score);
    return scored.slice(0, 32).map((s) => s.item);
  }, [query, problems, addTab, applyTemplate, activeTabLanguage]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [query]);

  if (!open) return null;

  const handleInputKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIndex((i) => (entries.length ? (i + 1) % entries.length : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIndex((i) => (entries.length ? (i - 1 + entries.length) % entries.length : 0));
    } else if (e.key === 'Enter' && entries[selectedIndex]) {
      e.preventDefault();
      if (e.shiftKey && entries[selectedIndex].onSecondary) {
        entries[selectedIndex].onSecondary?.();
      } else {
        entries[selectedIndex].onSelect();
      }
    }
  };

  return (
    <div
      className="fixed inset-0 z-[100] flex items-start justify-center pt-[6vh] sm:pt-[10vh] px-3 sm:px-4 bg-black/75 backdrop-blur-sm animate-bc-fade"
      onClick={() => setOpen(false)}
    >
      <div
        className="w-full max-w-2xl rounded-2xl border border-slate-700/80 bg-[#13131C] text-slate-100 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 px-4 py-3 border-b border-slate-800">
          <Search className="w-4 h-4 text-indigo-400 shrink-0" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={handleInputKeyDown}
            placeholder="Jump to any of 508 problems (#409, Two Sum), 15 languages, Vault, Rooms..."
            className="flex-1 bg-transparent text-sm text-slate-100 placeholder-slate-500 focus:outline-none"
          />
          <kbd className="hidden sm:inline-block px-1.5 py-0.5 rounded bg-slate-800 border border-slate-700 text-[10px] text-slate-400 font-mono">
            ESC
          </kbd>
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="p-1 rounded-lg hover:bg-slate-800 text-slate-400"
            aria-label="Close command palette"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="max-h-[64dvh] sm:max-h-[58vh] overflow-y-auto divide-y divide-slate-800/50">
          {entries.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-400">
              No matching problems, languages, or commands for &ldquo;{query}&rdquo;.
            </div>
          ) : (
            entries.map((entry, idx) => {
              const active = idx === selectedIndex;
              const Icon =
                entry.group === 'Problems'
                  ? BookOpen
                  : entry.group === 'Languages'
                    ? Code2
                    : entry.group === 'Templates'
                      ? FileCode2
                      : entry.id === 'nav-workspace'
                        ? FolderLock
                        : entry.id === 'nav-room'
                          ? Users
                          : entry.id === 'nav-status'
                            ? Sparkles
                            : entry.id === 'nav-templates'
                              ? Layers
                              : Terminal;
              return (
                <div
                  key={entry.id}
                  onMouseEnter={() => setSelectedIndex(idx)}
                  className={`flex items-center justify-between gap-3 px-4 py-2.5 cursor-pointer transition-colors ${
                    active ? 'bg-indigo-500/15' : 'hover:bg-slate-800/40'
                  }`}
                  onClick={entry.onSelect}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 border ${
                        active
                          ? 'bg-indigo-500/20 border-indigo-500/40 text-indigo-300'
                          : 'bg-[#0C0C12] border-slate-800 text-slate-400'
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs sm:text-sm font-medium text-slate-100 truncate">
                        {entry.title}
                      </div>
                      <div className="text-[11px] text-slate-400 truncate">{entry.subtitle}</div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {entry.onSecondary && entry.secondaryLabel && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          entry.onSecondary?.();
                        }}
                        className="px-2 py-1 rounded-md bg-indigo-500/20 hover:bg-indigo-500/35 border border-indigo-500/35 text-[11px] font-medium text-indigo-200"
                        title="Shift+Enter to open directly in Compiler"
                      >
                        {entry.secondaryLabel}
                      </button>
                    )}
                    {entry.badge && (
                      <span
                        className={`px-2 py-0.5 rounded-md border text-[10px] font-mono font-semibold ${
                          entry.badgeColor || 'text-slate-300 bg-slate-800 border-slate-700'
                        }`}
                      >
                        {entry.badge}
                      </span>
                    )}
                    <ArrowRight className={`w-3.5 h-3.5 ${active ? 'text-indigo-300' : 'text-slate-600'}`} />
                  </div>
                </div>
              );
            })
          )}
        </div>

        <div className="px-4 py-2 border-t border-slate-800 bg-[#0D0D14] flex items-center justify-between text-[11px] text-slate-400">
          <div className="flex items-center gap-3">
            <span>
              <kbd className="px-1 py-0.5 rounded bg-slate-800 text-slate-300 font-mono">↑↓</kbd> Navigate
            </span>
            <span>
              <kbd className="px-1 py-0.5 rounded bg-slate-800 text-slate-300 font-mono">↵</kbd> Open
            </span>
            <span className="hidden sm:inline">
              <kbd className="px-1 py-0.5 rounded bg-slate-800 text-slate-300 font-mono">⇧↵</kbd> Solve Problem in Compiler
            </span>
          </div>
          <span className="font-mono text-indigo-400">Box Code Unified Shell</span>
        </div>
      </div>
    </div>
  );
}
