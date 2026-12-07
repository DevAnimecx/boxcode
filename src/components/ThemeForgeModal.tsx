import React, { useState } from 'react';
import { Check, Copy, Palette, Share2, X } from 'lucide-react';
import {
  BUILTIN_THEMES,
  encodeThemeConfig,
  type ThemePalette,
} from '../data/themes';
import { useEditorStore } from '../store/useEditorStore';

interface ThemeForgeModalProps {
  onClose: () => void;
}

export function ThemeForgeModal({ onClose }: ThemeForgeModalProps) {
  const { customPalette, setCustomPalette } = useEditorStore();
  const [draft, setDraft] = useState<ThemePalette>(
    customPalette || { ...BUILTIN_THEMES[0], id: 'custom', name: 'My Custom Theme' }
  );
  const [copiedUrl, setCopiedUrl] = useState(false);

  const applyTheme = (p: ThemePalette) => {
    setDraft(p);
    setCustomPalette(p);
  };

  const shareTheme = () => {
    const encoded = encodeThemeConfig(draft);
    const url = `${window.location.origin}/editor?theme=${encoded}`;
    navigator.clipboard?.writeText(url);
    setCopiedUrl(true);
    setTimeout(() => setCopiedUrl(false), 1800);
  };

  const exportJson = () => {
    const blob = new Blob([JSON.stringify(draft, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${draft.name.toLowerCase().replace(/\s+/g, '-')}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const colorFields: Array<{ key: keyof ThemePalette; label: string }> = [
    { key: 'bg', label: 'Background' },
    { key: 'surface', label: 'Surface' },
    { key: 'text', label: 'Text' },
    { key: 'keyword', label: 'Keyword' },
    { key: 'string', label: 'String' },
    { key: 'number', label: 'Number' },
    { key: 'comment', label: 'Comment' },
    { key: 'function', label: 'Function' },
    { key: 'variable', label: 'Variable' },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/65 p-0 sm:p-4 animate-bc-fade"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-xl max-h-[88dvh] flex flex-col rounded-t-[24px] sm:rounded-[14px] border overflow-hidden"
        style={{
          backgroundColor: 'var(--bc-surface)',
          borderColor: 'var(--bc-border-strong)',
          color: 'var(--bc-text)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className="px-4 py-3 border-b flex items-center justify-between shrink-0"
          style={{ borderColor: 'var(--bc-border)' }}
        >
          <div className="flex items-center gap-2">
            <Palette className="w-4 h-4 text-[#818CF8]" />
            <h2 className="text-sm font-semibold m-0">Theme Forge · 12 Built-in + Custom</h2>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {/* Live code preview */}
          <div
            className="rounded-xl p-3 border font-mono-code text-xs leading-relaxed"
            style={{ backgroundColor: draft.bg, borderColor: 'var(--bc-border)', color: draft.text }}
          >
            <div>
              <span style={{ color: draft.comment }}>// Theme Preview: {draft.name}</span>
            </div>
            <div>
              <span style={{ color: draft.keyword }}>int</span>{' '}
              <span style={{ color: draft.function }}>sum</span>(
              <span style={{ color: draft.keyword }}>int</span>{' '}
              <span style={{ color: draft.variable }}>n</span>) {'{'}
            </div>
            <div className="pl-4">
              <span style={{ color: draft.keyword }}>return</span>{' '}
              <span style={{ color: draft.variable }}>n</span> +{' '}
              <span style={{ color: draft.number }}>42</span>;{' '}
              <span style={{ color: draft.string }}>&quot;ok&quot;</span>
            </div>
            <div>{'}'}</div>
          </div>

          {/* 12 Built-in themes */}
          <div className="space-y-2">
            <div className="text-xs font-semibold" style={{ color: 'var(--bc-text-secondary)' }}>
              12 Built-in Themes
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {BUILTIN_THEMES.map((t) => {
                const active = draft.id === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => applyTheme(t)}
                    className="p-2 rounded-lg border text-left transition-all active:scale-95"
                    style={{
                      backgroundColor: t.bg,
                      color: t.text,
                      borderColor: active ? '#4F46E5' : 'var(--bc-border-strong)',
                    }}
                  >
                    <div className="text-xs font-medium truncate">{t.name}</div>
                    <div className="flex items-center gap-1 mt-1.5">
                      {[t.keyword, t.string, t.number, t.function].map((c, i) => (
                        <span
                          key={i}
                          className="w-3 h-3 rounded-full"
                          style={{ backgroundColor: c }}
                        />
                      ))}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Custom Color Forge */}
          <div className="space-y-2 pt-2 border-t" style={{ borderColor: 'var(--bc-border)' }}>
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold" style={{ color: 'var(--bc-text-secondary)' }}>
                Custom Theme Builder
              </span>
              <label className="flex items-center gap-1.5 text-xs">
                <input
                  type="checkbox"
                  checked={draft.isLight}
                  onChange={(e) =>
                    applyTheme({ ...draft, id: 'custom', name: 'Custom', isLight: e.target.checked })
                  }
                />
                Light UI
              </label>
            </div>
            <div className="grid grid-cols-3 gap-2">
              {colorFields.map((f) => (
                <label
                  key={f.key}
                  className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border text-xs"
                  style={{ backgroundColor: 'var(--bc-bg)', borderColor: 'var(--bc-border)' }}
                >
                  <span className="truncate">{f.label}</span>
                  <input
                    type="color"
                    value={String(draft[f.key])}
                    onChange={(e) =>
                      applyTheme({
                        ...draft,
                        id: 'custom',
                        name: 'My Custom Theme',
                        [f.key]: e.target.value,
                      })
                    }
                    className="w-6 h-5 bg-transparent border-0 cursor-pointer"
                  />
                </label>
              ))}
            </div>
          </div>
        </div>

        <div
          className="px-4 py-3 border-t flex items-center justify-between gap-2 shrink-0"
          style={{ borderColor: 'var(--bc-border)' }}
        >
          <button
            type="button"
            onClick={exportJson}
            className="px-3 py-1.5 rounded-lg text-xs border"
            style={{ borderColor: 'var(--bc-border-strong)' }}
          >
            Export JSON
          </button>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={shareTheme}
              className="px-3 py-1.5 rounded-lg text-xs font-medium border flex items-center gap-1.5"
              style={{ borderColor: 'var(--bc-border-strong)' }}
            >
              {copiedUrl ? <Check className="w-3.5 h-3.5 text-[#34D399]" /> : <Share2 className="w-3.5 h-3.5" />}
              {copiedUrl ? 'Link Copied' : 'Share Theme URL'}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-1.5 rounded-lg text-xs font-semibold text-white"
              style={{ backgroundColor: 'var(--bc-primary)' }}
            >
              Done
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
