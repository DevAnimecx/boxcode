import React, { useMemo, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { AuthModal } from '../components/AuthModal';
import { MobileTabBar } from '../components/MobileTabBar';
import { WorldSwitcher } from '../components/WorldSwitcher';
import { LANGUAGES } from '../data/languages';
import { STARTER_TEMPLATES } from '../data/templates';
import { useEditorStore } from '../store/useEditorStore';
import { navigate } from '../utils/router';

export function TemplatesPage() {
  const applyTemplate = useEditorStore((s) => s.applyTemplate);
  const [showAuth, setShowAuth] = useState(false);
  const [langFilter, setLangFilter] = useState<string>('all');

  const availableLangs = useMemo(
    () => Array.from(new Set(STARTER_TEMPLATES.map((t) => t.language))),
    []
  );

  const filtered = useMemo(
    () =>
      langFilter === 'all'
        ? STARTER_TEMPLATES
        : STARTER_TEMPLATES.filter((t) => t.language === langFilter),
    [langFilter]
  );

  return (
    <div className="min-h-screen flex flex-col animate-bc-fade" style={{ backgroundColor: 'var(--bc-bg)' }}>
      <WorldSwitcher activeWorld="templates" onOpenAuth={() => setShowAuth(true)} />

      <main className="flex-1 max-w-5xl w-full mx-auto px-3 sm:px-6 py-6 sm:py-8 pb-24 md:pb-8 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div className="space-y-1">
            <h1 className="text-xl sm:text-2xl font-semibold">Starter Files</h1>
            <p className="text-xs sm:text-sm" style={{ color: 'var(--bc-text-secondary)' }}>
              Pick a starter file and jump straight into the Compiler IDE. Press{' '}
              <kbd className="px-1.5 py-0.5 rounded bg-slate-800 border border-slate-700 text-[11px] font-mono">
                ⌘K
              </kbd>{' '}
              anywhere to search all 508 Practice problems and 15 languages.
            </p>
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            <button
              type="button"
              onClick={() => setLangFilter('all')}
              className={`px-2.5 py-1 rounded-lg text-xs font-medium border transition-colors ${
                langFilter === 'all'
                  ? 'bg-sky-500/20 border-sky-500/50 text-sky-300'
                  : 'border-slate-800 text-slate-400 hover:text-slate-200'
              }`}
            >
              All ({STARTER_TEMPLATES.length})
            </button>
            {availableLangs.map((lang) => (
              <button
                key={lang}
                type="button"
                onClick={() => setLangFilter(lang)}
                className={`px-2.5 py-1 rounded-lg text-xs font-medium border transition-colors ${
                  langFilter === lang
                    ? 'bg-sky-500/20 border-sky-500/50 text-sky-300'
                    : 'border-slate-800 text-slate-400 hover:text-slate-200'
                }`}
              >
                {LANGUAGES[lang].shortLabel}
              </button>
            ))}
          </div>
        </div>

        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {filtered.map((tpl) => {
            const meta = LANGUAGES[tpl.language];
            return (
              <button
                key={tpl.id}
                type="button"
                onClick={() => {
                  applyTemplate(tpl);
                  navigate('/editor');
                }}
                className="text-left rounded-2xl border p-4 flex flex-col justify-between gap-3 hover:border-[#4F46E5] active:scale-[0.985] transition-all"
                style={{
                  backgroundColor: 'var(--bc-surface)',
                  borderColor: 'var(--bc-border)',
                  boxShadow: 'var(--bc-shadow)',
                }}
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="px-2 py-0.5 rounded font-mono-code text-[11px] font-medium bg-[#4F46E5]/15 text-[#818CF8]">
                      {meta.label}
                    </span>
                    <ArrowRight className="w-4 h-4 opacity-60" strokeWidth={1.5} />
                  </div>
                  <h2 className="text-sm font-semibold">{tpl.title}</h2>
                  <p className="text-xs leading-relaxed" style={{ color: 'var(--bc-text-secondary)' }}>
                    {tpl.description}
                  </p>
                </div>

                <pre
                  className="rounded-lg p-2.5 text-[11px] font-mono-code overflow-hidden max-h-20 border"
                  style={{
                    backgroundColor: 'var(--bc-bg)',
                    borderColor: 'var(--bc-border)',
                    color: 'var(--bc-text-secondary)',
                  }}
                >
                  {(tpl.language === 'html' ? tpl.htmlCode : tpl.code)?.trim()}
                </pre>
              </button>
            );
          })}
        </div>
      </main>
      {showAuth && <AuthModal onClose={() => setShowAuth(false)} />}
      <MobileTabBar active="explore" />
    </div>
  );
}
